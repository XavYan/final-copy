import {
  decodePDFRawStream,
  EncryptedPDFError,
  ParseSpeeds,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFInvalidObject,
  PDFName,
  type PDFObject,
  PDFPageLeaf,
  PDFPageTree,
  PDFRawStream,
  PDFRef,
  UnsupportedEncodingError,
} from '@cantoo/pdf-lib'
import { AppError, isMemoryError } from './errors'
import type { InputFile } from './types'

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
    throw new AppError(isMemoryError(error) ? 'memoria' : 'danado', { cause: error })
  }
}

export async function inspectPdf(file: InputFile): Promise<{ pageCount: number; needsPassword: boolean }> {
  try {
    const doc = await openPdf(file)
    return { pageCount: doc.getPageCount(), needsPassword: false }
  } catch (error) {
    if (!file.password && error instanceof AppError && error.code === 'contrasena') {
      return { pageCount: 0, needsPassword: true }
    }
    throw error
  }
}

export function savePdf(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save()
}

async function load(file: InputFile): Promise<PDFDocument> {
  // La contraseña vacía abre también los PDF que solo tienen restricciones.
  for (const password of new Set(['', file.password ?? ''])) {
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
    try {
      decodePDFRawStream(part).decode()
    } catch (error) {
      // Una compresión que pdf-lib no conoce se copia tal cual, no es un daño.
      if (!(error instanceof UnsupportedEncodingError)) throw error
    }
  }
}

/** Detecta los archivos cortados, por ejemplo por una descarga a medias. */
function checkEnding(doc: PDFDocument, bytes: Uint8Array): void {
  const end = lastIndexOf(bytes, '%%EOF')
  if (end < 0) return checkReferences(doc)
  // Detrás de una marca de fin puede haber una ampliación del documento, pero ha de estar entera.
  const tail = latin1(bytes.subarray(end + 5))
  if (/^\s*\d/.test(tail) && !tail.includes('startxref')) throw new AppError('danado')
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
