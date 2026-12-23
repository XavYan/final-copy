import {
  PDFArray,
  PDFCatalog,
  PDFDict,
  type PDFDocument,
  PDFHexString,
  PDFInvalidObject,
  type PDFObject,
  PDFPageLeaf,
  PDFPageTree,
  PDFStream,
  PDFString,
  type SecurityOptions,
} from '@cantoo/pdf-lib'
import { name, toHex } from './objects'

export interface EncryptedPdf {
  bytes: Uint8Array
  /** Había objetos ilegibles, que se quedan fuera para no dejarlos sin cifrar. */
  lost: boolean
}

/** Guarda el documento con contraseña. Después no se puede seguir usando, porque sus contenidos quedan cifrados. */
export async function encryptPdf(doc: PDFDocument, options: SecurityOptions): Promise<EncryptedPdf> {
  let lost = false
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFInvalidObject) lost = doc.context.delete(ref) || lost
  }
  // La norma pide que el título y el autor estén en un objeto aparte. Si no, no se cifrarían.
  const { trailerInfo } = doc.context
  if (trailerInfo.Info instanceof PDFDict) trailerInfo.Info = doc.context.register(trailerInfo.Info)
  doc.encrypt(options)
  encryptLooseTexts(doc)
  return { bytes: await doc.save({ useObjectStreams: true }), lost }
}

/**
 * pdf-lib solo cifra los contenidos. Los textos de los objetos que guarda sueltos, como
 * el catálogo o las páginas, los deja a la vista, y al abrir el archivo salen estropeados.
 */
function encryptLooseTexts({ context }: PDFDocument): void {
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (ref === context.trailerInfo.Encrypt) continue
    const signature = object instanceof PDFDict && object.lookup(name('Type')) === name('Sig')
    const loose =
      object instanceof PDFStream ||
      object instanceof PDFCatalog ||
      object instanceof PDFPageTree ||
      object instanceof PDFPageLeaf ||
      ref.generationNumber !== 0 ||
      signature
    if (!loose) continue
    const encrypt = context.security!.getEncryptFn(ref.objectNumber, ref.generationNumber)
    const visit = (value: PDFObject): PDFObject => {
      if (value instanceof PDFString || value instanceof PDFHexString) return toHex(encrypt(value.asBytes()))
      if (value instanceof PDFArray) value.asArray().forEach((item, i) => value.set(i, visit(item)))
      else if (value instanceof PDFDict) value.entries().forEach(([key, item]) => value.set(key, visit(item)))
      return value
    }
    const dict = object instanceof PDFStream ? object.dict : object
    // La norma deja sin cifrar la firma en sí.
    const contents = signature ? object.get(name('Contents')) : undefined
    visit(dict)
    if (contents && signature) object.set(name('Contents'), contents)
  }
}
