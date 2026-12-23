import {
  concatTransformationMatrix,
  drawObject,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
} from '@cantoo/pdf-lib'
import { AppError, isMemoryError } from '../../core/errors'
import { baseName } from '../../core/files'
import { jpegOrientation } from '../../core/jpeg'
import { savePdf } from '../../core/pdf'
import type { InputFile, OutputFile, Run } from '../../core/types'
import type { ImagesOptions } from './index'
import { type Layout, place, upright } from './layout'

export const run: Run<ImagesOptions> = async (files, { order, merge, ...layout }, ctx) => {
  const images = order.map((id) => files.find((file) => file.id === id)!)
  const outputs: OutputFile[] = []
  const finish = async (doc: PDFDocument, name: string) => {
    outputs.push({ name: `${name}.pdf`, mime: 'application/pdf', bytes: await savePdf(doc) })
  }
  let doc = await PDFDocument.create()
  for (const [i, image] of images.entries()) {
    await addImage(doc, image, layout)
    if (!merge) {
      await finish(doc, baseName(image.name))
      doc = await PDFDocument.create()
    }
    ctx.progress(i + 1, images.length)
  }
  if (merge) await finish(doc, images.length === 1 ? baseName(images[0]!.name) : 'imagenes')
  return { files: outputs, zipName: 'imagenes.zip', warnings: [] }
}

/** La imagen se guarda tal cual, sin volver a comprimirla. Si es una foto girada, la endereza el PDF. */
async function addImage(doc: PDFDocument, { bytes, mime }: InputFile, layout: Layout): Promise<void> {
  const jpeg = mime === 'image/jpeg'
  const image = await (jpeg ? doc.embedJpg(bytes) : doc.embedPng(bytes)).catch((cause) => {
    throw new AppError(isMemoryError(cause) ? 'memoria' : 'no-valido', { cause })
  })
  const orientation = jpeg ? jpegOrientation(bytes) : 1
  const { width, height } = image
  const { page: size, ...box } = place(orientation > 4 ? [height, width] : [width, height], layout)
  const page = doc.addPage(size)
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(...upright(orientation, box)),
    drawObject(page.node.newXObject('Imagen', image.ref)),
    popGraphicsState(),
  )
  // Los datos se escriben ya en el documento, para no tener todas las imágenes abiertas a la vez.
  await image.embed()
}
