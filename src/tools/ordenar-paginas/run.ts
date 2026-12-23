import { PDFDocument, type PDFRef } from '@cantoo/pdf-lib'
import { appendFile } from '../../core/appendFile'
import { baseName, nameAmong } from '../../core/files'
import { name } from '../../core/objects'
import { openPdf, savePdf } from '../../core/pdf'
import { arrangePages } from '../../core/removePages'
import type { InputFile, Run, RunContext } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { SortOptions } from './index'

export const run: Run<SortOptions> = async (files, { sequence }, ctx) => {
  const used = files.filter((file) => sequence.some(({ fileId }) => fileId === file.id))
  const { doc, warnings } = used.length === 1 ? await sortOne(used[0]!, sequence, nameAmong(files, used[0]!)) : await mix(used, sequence, ctx)
  const bytes = await savePdf(doc)
  ctx.progress(used.length + 1, used.length + 1)
  return { files: [{ name: `${baseName(files[0]!.name)}_ordenado.pdf`, mime: 'application/pdf', bytes }], warnings }
}

/** Con un solo archivo no se copia nada: conserva sus campos y su índice lateral. */
async function sortOne(file: InputFile, sequence: SortOptions['sequence'], shownName: string) {
  const doc = await openPdf(file)
  const warnings = lossWarnings(file, doc, shownName)
  arrangePages(doc, sequence.map(({ page }) => page - 1))
  return { doc, warnings }
}

async function mix(files: InputFile[], sequence: SortOptions['sequence'], ctx: RunContext) {
  const doc = await PDFDocument.create()
  const warnings: string[] = []
  const position = new Map(sequence.map((item, i) => [item, i]))
  const refs: PDFRef[] = []
  for (const [i, file] of files.entries()) {
    const own = sequence.filter(({ fileId }) => fileId === file.id)
    const before = doc.getPageCount()
    warnings.push(...(await appendFile(doc, file, own.map(({ page }) => page - 1), nameAmong(files, file))))
    own.forEach((item, n) => {
      refs[position.get(item)!] = doc.getPage(before + n).ref
    })
    ctx.progress(i + 1, files.length + 1)
  }
  doc.catalog.Pages().set(name('Kids'), doc.context.obj(refs))
  return { doc, warnings }
}
