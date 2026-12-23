import type { PDFDocument } from '@cantoo/pdf-lib'
import { appendPages, hasOutline } from './copy'
import { flattenForm } from './form'
import { openPdf } from './pdf'
import type { InputFile } from './types'
import { lossWarnings } from './warnings'

/** Añade páginas de un archivo (todas, o las indicadas desde 0) y devuelve qué se pierde por el camino. */
export async function appendFile(target: PDFDocument, file: InputFile, indices?: number[]): Promise<string[]> {
  const doc = await openPdf(file)
  const warnings = lossWarnings(file, doc)
  // Los campos no sobreviven a la copia, y los de dos archivos podrían llamarse igual.
  const { hadFields, incomplete } = flattenForm(doc)
  await appendPages(target, doc, indices)
  if (hadFields) warnings.push(`Los campos rellenables de ${file.name} ahora son texto fijo.`)
  if (incomplete) warnings.push(`Revisa ${file.name}: algún dato de sus campos no se ha podido mostrar entero.`)
  if (hasOutline(doc)) warnings.push(`El índice lateral de ${file.name} no pasa al resultado.`)
  return warnings
}
