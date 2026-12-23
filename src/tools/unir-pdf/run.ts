import { PDFDocument } from '@cantoo/pdf-lib'
import { appendPages, hasOutline } from '../../core/copy'
import { flattenForm } from '../../core/form'
import { openPdf, savePdf } from '../../core/pdf'
import type { Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { JoinOptions } from './index'

export const run: Run<JoinOptions> = async (files, { order }, ctx) => {
  const sorted = order.map((id) => {
    const file = files.find((f) => f.id === id)
    if (!file) throw new Error(`Falta el archivo ${id}`)
    return file
  })
  const joined = await PDFDocument.create()
  const warnings: string[] = []
  for (const [i, file] of sorted.entries()) {
    const doc = await openPdf(file)
    // Los campos no sobreviven a la copia, y los de dos archivos podrían llamarse igual.
    const losses = lossWarnings(file, doc)
    const { hadFields, incomplete } = flattenForm(doc)
    await appendPages(joined, doc)
    warnings.push(...losses)
    if (hadFields) warnings.push(`Los campos rellenables de ${file.name} ahora son texto fijo.`)
    if (incomplete) warnings.push(`Revisa ${file.name}: algún dato de sus campos no se ha podido mostrar entero.`)
    if (hasOutline(doc)) warnings.push(`El índice lateral de ${file.name} no pasa al resultado.`)
    ctx.progress(i + 1, sorted.length)
  }
  return {
    files: [{ name: 'unido.pdf', mime: 'application/pdf', bytes: await savePdf(joined) }],
    warnings,
  }
}
