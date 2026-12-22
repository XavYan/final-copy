import { PDFDocument } from '@cantoo/pdf-lib'
import { flattenForm } from '../../core/form'
import { openPdf, savePdf } from '../../core/pdf'
import type { Run } from '../../core/types'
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
    const { hadFields, incomplete } = flattenForm(doc)
    for (const page of await joined.copyPages(doc, doc.getPageIndices())) joined.addPage(page)
    if (file.password) warnings.push(`${file.name} tenía contraseña y el resultado no la tiene.`)
    if (hadFields) warnings.push(`Los campos rellenables de ${file.name} ahora son texto fijo.`)
    if (incomplete) warnings.push(`Revisa ${file.name}: algún dato de sus campos no se ha podido mostrar entero.`)
    ctx.progress(i + 1, sorted.length)
  }
  return {
    files: [{ name: 'unido.pdf', mime: 'application/pdf', bytes: await savePdf(joined) }],
    warnings,
  }
}
