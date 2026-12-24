import { baseName } from '../../core/files'
import { frameOf } from '../../core/frame'
import { openPdf, savePdf } from '../../core/pdf'
import type { Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { CropOptions } from './index'

export const run: Run<CropOptions> = async ([file], { scope, page: only, cut }, ctx) => {
  const doc = await openPdf(file!)
  const warnings = [...lossWarnings(file!, doc), 'Lo recortado deja de verse, pero sigue dentro del archivo.']
  const all = doc.getPages()
  // Una misma página puede estar en dos sitios del PDF: se recorta una sola vez.
  const pages = [...new Map((scope === 'una' ? [all[only - 1]!] : all).map((page) => [page.node, page])).values()]
  for (const [i, page] of pages.entries()) {
    const { width, height, matrix } = frameOf(page)
    const [a, b, c, d, e, f] = matrix
    const place = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f] as const
    const [x1, y1] = place(cut.left * width, cut.bottom * height)
    const [x2, y2] = place((1 - cut.right) * width, (1 - cut.top) * height)
    page.setCropBox(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
    ctx.progress(i + 1, pages.length)
  }
  return { files: [{ name: `${baseName(file!.name)}_recortado.pdf`, mime: 'application/pdf', bytes: await savePdf(doc) }], warnings }
}
