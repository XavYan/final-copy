import {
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
} from '@cantoo/pdf-lib'
import { AppError } from './errors'
import type { InputFile } from './types'

/** Abre un PDF. Si solo tiene restricciones de uso, se abre sin pedir nada. */
export async function openPdf(file: InputFile): Promise<PDFDocument> {
  if (!latin1(file.bytes.subarray(0, 1024)).includes('%PDF-')) throw new AppError('no-valido')
  try {
    const doc = await load(file)
    removeOldXref(doc)
    checkPages(doc)
    if (!latin1(file.bytes.subarray(-1024)).includes('%%EOF')) checkReferences(doc)
    return doc
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error instanceof RangeError && /allocation/i.test(error.message)) {
      throw new AppError('memoria', { cause: error })
    }
    throw new AppError('danado', { cause: error })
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

/** pdf-lib se salta sin avisar las páginas que no encuentra. Aquí se rechazan. */
function checkPages(doc: PDFDocument): void {
  const visit = (tree: PDFPageTree) => {
    const kids = tree.Kids()
    for (let i = 0; i < kids.size(); i++) {
      const kid = kids.lookup(i)
      if (kid instanceof PDFPageTree) visit(kid)
      else if (!(kid instanceof PDFPageLeaf)) throw new AppError('danado')
    }
  }
  visit(doc.catalog.Pages())
  if (doc.getPageCount() === 0) throw new AppError('danado')
}

/** A un archivo cortado pueden faltarle textos o imágenes aunque estén todas sus páginas. */
function checkReferences({ context }: PDFDocument): void {
  const check = (object: PDFObject | undefined): void => {
    if (object instanceof PDFRef) {
      if (!context.lookup(object)) throw new AppError('danado')
    } else if (object instanceof PDFArray) object.asArray().forEach(check)
    else if (object instanceof PDFDict) object.values().forEach(check)
    else if (object instanceof PDFRawStream) check(object.dict)
  }
  for (const [, object] of context.enumerateIndirectObjects()) check(object)
}

function latin1(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes)
}
