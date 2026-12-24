import {
  concatTransformationMatrix,
  drawObject,
  type PDFPage,
  popGraphicsState,
  pushGraphicsState,
  setGraphicsState,
} from '@cantoo/pdf-lib'
import { baseName } from '../../core/files'
import { frameOf, stamp } from '../../core/frame'
import { upright } from '../../core/image'
import { openPdf, savePdf } from '../../core/pdf'
import { dropPdfaClaim } from '../../core/pdfa'
import type { InputFile, Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import { colorOf, embedImage, embedLetter, widthOf } from '../../core/write'
import { baseline, markSize, placeMarks, type WatermarkOptions } from './layout'

export const run: Run<WatermarkOptions> = async ([file], options, ctx) => {
  const doc = await openPdf(file!)
  const warnings = lossWarnings(file!, doc)
  if (dropPdfaClaim(doc)) warnings.push(`${file!.name} deja de cumplir la norma PDF/A, que limita lo que se puede añadir.`)
  const pages = doc.getPages()
  const mark = options.kind === 'texto' ? await textMark(doc, options) : await imageMark(doc, options.image!)
  const angle = (options.turn * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  // Una misma página puede estar en dos sitios del PDF: se marca una sola vez.
  const chosen = [...new Map(options.pages.map((number) => [pages[number - 1]!.node, pages[number - 1]!])).values()]
  for (const [i, page] of chosen.entries()) {
    const { width, height } = frameOf(page)
    const size = markSize(options, width, mark.width)
    stamp(page, options.layer, (sheet) => {
      const draw = mark.prepare(sheet, size)
      const { opacity } = options
      sheet.pushOperators(setGraphicsState(sheet.node.newExtGState('GS', doc.context.obj({ ca: opacity, CA: opacity }))))
      for (const [x, y] of placeMarks([width, height], size, options)) {
        sheet.pushOperators(pushGraphicsState(), concatTransformationMatrix(cos, sin, -sin, cos, x, y))
        draw()
        sheet.pushOperators(popGraphicsState())
      }
    })
    ctx.progress(i + 1, chosen.length)
  }
  return { files: [{ name: `${baseName(file!.name)}_marca.pdf`, mime: 'application/pdf', bytes: await savePdf(doc) }], warnings }
}

interface Mark {
  /** Lo que ocupa el texto a lo ancho. */
  width: number
  /** Deja lista una hoja y da la función que dibuja una copia con el centro en el origen. */
  prepare(sheet: PDFPage, size: [number, number]): () => void
}

async function textMark(doc: PDFPage['doc'], { text: written, letter, size, color: hex }: WatermarkOptions): Promise<Mark> {
  const text = written.normalize('NFC')
  const font = await embedLetter(doc, letter)
  const color = colorOf(hex)
  const width = widthOf(font, text, size)
  return {
    width,
    prepare(sheet) {
      sheet.setFont(font)
      return () => sheet.drawText(text, { x: -width / 2, y: baseline * size, size, color })
    },
  }
}

async function imageMark(doc: PDFPage['doc'], file: InputFile): Promise<Mark> {
  const { image, orientation } = await embedImage(doc, file, file.name)
  await image.embed()
  return {
    width: 0,
    prepare(sheet, [width, height]) {
      const key = sheet.node.newXObject('Marca', image.ref)
      const matrix = upright(orientation, { x: -width / 2, y: -height / 2, width, height })
      return () => sheet.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrix), drawObject(key), popGraphicsState())
    },
  }
}
