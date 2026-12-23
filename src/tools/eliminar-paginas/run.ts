import { baseName } from '../../core/files'
import { openPdf, savePdf } from '../../core/pdf'
import { removePages } from '../../core/removePages'
import type { Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { RemoveOptions } from './index'

export const run: Run<RemoveOptions> = async ([file], { pages }, ctx) => {
  const doc = await openPdf(file!)
  const warnings = lossWarnings(file!, doc)
  ctx.progress(1, 2)
  removePages(doc, pages.map((page) => page - 1))
  const bytes = await savePdf(doc)
  ctx.progress(2, 2)
  return { files: [{ name: `${baseName(file!.name)}_sin-paginas.pdf`, mime: 'application/pdf', bytes }], warnings }
}
