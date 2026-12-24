import { PDFDict, type PDFDocument } from '@cantoo/pdf-lib'
import { arrayAt, dictAt, name as pdfName } from './objects'
import type { InputFile } from './types'

/** Lo que cualquier cambio en un PDF hace perder, para avisar de ello. */
export function lossWarnings(file: InputFile, doc: PDFDocument, name = file.name): string[] {
  const warnings: string[] = []
  if (file.password) warnings.push(`${name} tenía contraseña y el resultado no la tiene.`)
  // Sin contraseña de apertura se abre sin pedir nada, y al guardarlo sale libre.
  else if (doc.context.isDecrypted) warnings.push(`${name} tenía restricciones de uso y el resultado no las tiene.`)
  return [...warnings, ...signatureWarnings(doc, name)]
}

export function signatureWarnings(doc: PDFDocument, name: string): string[] {
  return isSigned(doc) ? [`La firma digital de ${name} deja de ser válida.`] : []
}

function isSigned(doc: PDFDocument): boolean {
  const visit = (dict: PDFDict | undefined, key: string, depth: number): boolean => {
    const list = arrayAt(dict, key)
    if (!list || depth > 32) return false
    return list.asArray().some((_, i) => {
      const field = list.lookup(i)
      if (!(field instanceof PDFDict)) return false
      return (field.lookup(pdfName('FT')) === pdfName('Sig') && dictAt(field, 'V') !== undefined) || visit(field, 'Kids', depth + 1)
    })
  }
  return visit(dictAt(doc.catalog, 'AcroForm'), 'Fields', 0)
}
