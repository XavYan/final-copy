import { baseName } from '../../core/files'
import { frameOf, stamp } from '../../core/frame'
import { openPdf, savePdf } from '../../core/pdf'
import { dropPdfaClaim } from '../../core/pdfa'
import type { Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import { colorOf, embedLetter, widthOf } from '../../core/write'
import { type NumberOptions, numbersFor } from './layout'

export const run: Run<NumberOptions> = async ([file], options, ctx) => {
  const doc = await openPdf(file!)
  const warnings = lossWarnings(file!, doc)
  if (dropPdfaClaim(doc)) warnings.push(`${file!.name} deja de cumplir la norma PDF/A, que pide guardar las letras dentro del archivo.`)
  const pages = doc.getPages()
  const font = await embedLetter(doc, options.letter)
  const color = colorOf(options.color)
  const { size } = options
  const numbers = numbersFor(options, pages.map((page) => [frameOf(page).width, frameOf(page).height]))
  for (const [i, { page, text, x, y, anchor }] of numbers.entries()) {
    const width = widthOf(font, text, size)
    const start = x - (anchor === 'start' ? 0 : anchor === 'middle' ? width / 2 : width)
    stamp(pages[page - 1]!, 'encima', (target) => target.drawText(text, { x: start, y, size, font, color }))
    ctx.progress(i + 1, numbers.length)
  }
  return { files: [{ name: `${baseName(file!.name)}_numerado.pdf`, mime: 'application/pdf', bytes: await savePdf(doc) }], warnings }
}
