import {
  decodePDFRawStream,
  EncryptedPDFError,
  ParseSpeeds,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFInvalidObject,
  PDFName,
  PDFNumber,
  type PDFObject,
  type PDFPage,
  PDFPageLeaf,
  PDFPageTree,
  PDFRawStream,
  PDFRef,
  UnsupportedEncodingError,
} from '@cantoo/pdf-lib'
import { passwordForms, useOwnDecryption } from './decrypt'
import { AppError, isMemoryError } from './errors'
import type { InputFile } from './types'

useOwnDecryption()

/** Abre un PDF. Si solo tiene restricciones de uso, se abre sin pedir nada. */
export async function openPdf(file: InputFile): Promise<PDFDocument> {
  if (!latin1(file.bytes.subarray(0, 1024)).includes('%PDF-')) throw new AppError('no-valido')
  try {
    const doc = await load(file)
    removeOldXref(doc)
    checkPages(doc)
    checkEnding(doc, file.bytes)
    return doc
  } catch (error) {
    if (error instanceof AppError) throw error
    if (isUnknownEncryption(error)) throw new AppError('cifrado', { cause: error })
    throw new AppError(isMemoryError(error) ? 'memoria' : 'danado', { cause: error })
  }
}

/** Si el archivo pide contraseña o tiene restricciones de uso. */
export async function isProtected(file: InputFile): Promise<boolean> {
  const doc = await PDFDocument.load(file.bytes, { ignoreEncryption: true, updateMetadata: false, parseSpeed: ParseSpeeds.Fast })
  return doc.isEncrypted
}

export interface Inspection {
  needsPassword: boolean
  pageCount: number
  /** Ancho y alto de cada página, tal como se ve. */
  pageSizes: [number, number][]
}

export async function inspectPdf(file: InputFile): Promise<Inspection> {
  try {
    const doc = await openPdf(file)
    const pageSizes = doc.getPages().map(visibleSize)
    return { needsPassword: false, pageCount: pageSizes.length, pageSizes }
  } catch (error) {
    if (!file.password && error instanceof AppError && error.code === 'contrasena') {
      return { needsPassword: true, pageCount: 0, pageSizes: [] }
    }
    throw error
  }
}

/** Los grados que gira la página al verla: 0, 90, 180 o 270. */
export function rotationOf(page: PDFPage): number {
  const rotate = page.node.getInheritableAttribute(PDFName.of('Rotate'))
  const value = rotate && page.doc.context.lookup(rotate)
  const angle = value instanceof PDFNumber ? value.asNumber() : 0
  return angle % 90 === 0 ? ((angle % 360) + 360) % 360 : 0
}

function visibleSize(page: PDFPage): [number, number] {
  const crop = sizeOf([() => page.getMediaBox(), () => page.getCropBox()])
  // Sin medidas válidas, los lectores usan el tamaño carta.
  const size = crop ?? sizeOf([() => page.getMediaBox()]) ?? [612, 792]
  return rotationOf(page) % 180 === 0 ? size : [size[1], size[0]]
}

/** Ancho y alto de la parte común de varios recuadros, si la hay. */
function sizeOf(boxes: (() => { x: number; y: number; width: number; height: number })[]): [number, number] | undefined {
  try {
    const all = boxes.map((box) => box())
    const side = (from: (box: (typeof all)[number]) => number, to: (box: (typeof all)[number]) => number) =>
      Math.min(...all.map((box) => Math.max(from(box), to(box)))) - Math.max(...all.map((box) => Math.min(from(box), to(box))))
    const size: [number, number] = [side((b) => b.x, (b) => b.x + b.width), side((b) => b.y, (b) => b.y + b.height)]
    return size.every((length) => length > 0) ? size : undefined
  } catch {
    return undefined
  }
}

export function savePdf(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save()
}

async function load(file: InputFile): Promise<PDFDocument> {
  // La contraseña vacía abre también los PDF que solo tienen restricciones.
  for (const password of new Set(['', ...passwordForms(file.password ?? '')])) {
    try {
      return await PDFDocument.load(file.bytes, {
        password,
        updateMetadata: false,
        parseSpeed: ParseSpeeds.Fast,
      })
    } catch (error) {
      if (!isPasswordError(error)) throw error
    }
  }
  throw new AppError('contrasena')
}

/** pdf-lib avisa de una contraseña incorrecta con un Error normal, sin clase propia. */
function isPasswordError(error: unknown): boolean {
  return (
    error instanceof EncryptedPDFError ||
    (error instanceof Error && /^(NEEDS PASSWORD|Password incorrect)$/.test(error.message))
  )
}

/** Los certificados y los métodos fuera de la norma. pdf-lib tampoco tiene una clase para esto. */
function isUnknownEncryption(error: unknown): boolean {
  return error instanceof Error && /^(unknown encryption method|unsupported encryption algorithm)/i.test(error.message)
}

/**
 * pdf-lib conserva como un objeto más el índice del archivo original. Si el
 * original estaba cifrado, ese índice hace que la copia guardada parezca
 * cifrada al volver a abrirla, así que se quita.
 */
function removeOldXref({ context }: PDFDocument): void {
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (isOldXref(object)) context.delete(ref)
  }
}

function isOldXref(object: PDFObject): boolean {
  if (object instanceof PDFRawStream) return object.dict.get(PDFName.of('Type')) === PDFName.of('XRef')
  if (!(object instanceof PDFInvalidObject)) return false
  const bytes = new Uint8Array(object.sizeInBytes())
  object.copyBytesInto(bytes, 0)
  return /\/Type\s*\/XRef\b/.test(latin1(bytes.subarray(0, 1024)))
}

/** pdf-lib se salta sin avisar las páginas y los textos que no puede leer. Aquí se rechazan. */
function checkPages(doc: PDFDocument): void {
  const visit = (tree: PDFPageTree) => {
    const kids = tree.Kids()
    for (let i = 0; i < kids.size(); i++) {
      const kid = kids.lookup(i)
      if (kid instanceof PDFPageTree) visit(kid)
      else if (kid instanceof PDFPageLeaf) checkContents(kid)
      else throw new AppError('danado')
    }
  }
  visit(doc.catalog.Pages())
  if (doc.getPageCount() === 0) throw new AppError('danado')
}

function checkContents(page: PDFPageLeaf): void {
  const name = PDFName.of('Contents')
  if (!page.has(name)) return
  const contents = page.lookup(name)
  const parts = contents instanceof PDFArray ? contents.asArray().map((_, i) => contents.lookup(i)) : [contents]
  for (const part of parts) {
    if (!(part instanceof PDFRawStream)) throw new AppError('danado')
    if (part.contents.length > 0 && !isReadable(part)) throw new AppError('danado')
  }
}

function isReadable(stream: PDFRawStream): boolean {
  const list = (key: string) => {
    const value = stream.dict.lookup(PDFName.of(key))
    return value instanceof PDFArray ? value.asArray().map((_, i) => value.lookup(i)) : [value]
  }
  const params = list('DecodeParms')
  let data = stream.contents
  try {
    for (const [i, filter] of list('Filter').entries()) {
      if (!filter) continue
      const step = PDFDict.withContext(stream.dict.context)
      step.set(PDFName.of('Filter'), filter)
      if (params[i]) step.set(PDFName.of('DecodeParms'), params[i])
      const decoded = decodePDFRawStream(PDFRawStream.of(step, data)).decode()
      if (filter === PDFName.of('FlateDecode') && !endsWithChecksum(data, decoded)) return false
      data = decoded
    }
    return true
  } catch (error) {
    if (isMemoryError(error)) throw error
    // Una compresión que pdf-lib no conoce se copia tal cual, no es un daño.
    return error instanceof UnsupportedEncodingError
  }
}

/**
 * pdf-lib no comprueba la suma de control que cierra los datos comprimidos, y si
 * están estropeados devuelve lo que puede. Detrás de ella puede haber algún byte suelto.
 */
function endsWithChecksum(compressed: Uint8Array, decoded: Uint8Array): boolean {
  const sum = adler32(decoded)
  const end = compressed.slice(-16)
  const view = new DataView(end.buffer)
  return end.some((_, i) => i + 4 <= end.length && view.getUint32(i) === sum)
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (const byte of bytes) {
    a = (a + byte) % 65521
    b = (b + a) % 65521
  }
  return b * 65536 + a
}

/** Detecta los archivos cortados, por ejemplo por una descarga a medias. */
function checkEnding(doc: PDFDocument, bytes: Uint8Array): void {
  const end = lastIndexOf(bytes, '%%EOF')
  if (end < 0) return checkReferences(doc)
  // Detrás de una marca de fin puede haber una ampliación del documento, pero ha de estar entera.
  const tail = latin1(bytes.subarray(end + 5))
  if (tail.includes('startxref')) return
  if (/^\s*\d/.test(tail)) throw new AppError('danado')
  // La última marca puede ser la de un PDF adjunto dentro de un archivo cortado.
  if (/[^\s\0]/.test(tail)) checkReferences(doc)
}

/** A un archivo cortado pueden faltarle letras o imágenes aunque estén todas sus páginas. */
function checkReferences({ context }: PDFDocument): void {
  const check = (object: PDFObject | undefined): void => {
    if (object instanceof PDFRef) {
      const target = context.lookup(object)
      if (!target || target instanceof PDFInvalidObject) throw new AppError('danado')
    } else if (object instanceof PDFArray) object.asArray().forEach(check)
    else if (object instanceof PDFDict) object.values().forEach(check)
    else if (object instanceof PDFRawStream) check(object.dict)
  }
  for (const [, object] of context.enumerateIndirectObjects()) check(object)
}

function lastIndexOf(bytes: Uint8Array, text: string): number {
  const codes = [...text].map((char) => char.charCodeAt(0))
  let at = bytes.lastIndexOf(codes[0]!)
  while (at >= 0 && !codes.every((code, i) => bytes[at + i] === code)) {
    at = at === 0 ? -1 : bytes.lastIndexOf(codes[0]!, at - 1)
  }
  return at
}

function latin1(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes)
}
