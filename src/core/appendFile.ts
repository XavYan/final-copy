import type { PDFDocument } from '@cantoo/pdf-lib'
import { appendPages, hasAttachments, hasOutline } from './copy'
import { flattenForm } from './form'
import { annotationsOf, isWidget } from './objects'
import { openPdf } from './pdf'
import type { InputFile } from './types'
import { lossWarnings } from './warnings'

/**
 * Abre un archivo del que se van a copiar páginas con `appendPages` (todas, o las
 * indicadas desde 0), y dice qué se pierde por el camino.
 */
export async function openForCopy(
  file: InputFile,
  indices?: number[],
  /** Cómo llamar al archivo en los avisos. */
  name = file.name,
): Promise<{ doc: PDFDocument; warnings: string[] }> {
  const doc = await openPdf(file)
  const warnings = lossWarnings(file, doc, name)
  const showsFields = (indices ?? doc.getPageIndices()).some((index) => annotationsOf(doc.getPage(index).node).some(isWidget))
  // Los campos no sobreviven a la copia, y los de dos archivos podrían llamarse igual.
  const { hadFields, incomplete } = flattenForm(doc)
  if (hadFields && showsFields) warnings.push(`Los campos rellenables de ${name} ahora son texto fijo.`)
  if (incomplete && showsFields) warnings.push(`Revisa ${name}: algún dato de sus campos no se ha podido mostrar entero.`)
  if (hasOutline(doc)) warnings.push(`El índice lateral de ${name} no pasa al resultado.`)
  if (hasAttachments(doc)) warnings.push(`Los archivos adjuntos de ${name} no pasan al resultado.`)
  return { doc, warnings }
}

/** Añade páginas de un archivo a otro documento y devuelve los avisos. */
export async function appendFile(
  target: PDFDocument,
  file: InputFile,
  indices?: number[],
  name = file.name,
): Promise<string[]> {
  const { doc, warnings } = await openForCopy(file, indices, name)
  await appendPages(target, doc, indices)
  return warnings
}
