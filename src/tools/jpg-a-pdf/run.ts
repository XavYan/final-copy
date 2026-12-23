import {
  concatTransformationMatrix,
  drawObject,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
} from '@cantoo/pdf-lib'
import { AppError, isMemoryError } from '../../core/errors'
import { baseName, nameAmong } from '../../core/files'
import { plainImage, upright, uprightSize } from '../../core/image'
import { savePdf } from '../../core/pdf'
import type { InputFile, OutputFile, Run } from '../../core/types'
import type { ImagesOptions } from './index'
import { type Layout, place } from './layout'

export const run: Run<ImagesOptions> = async (files, { order, merge, ...layout }, ctx) => {
  const images = order.map((id) => files.find((file) => file.id === id)!)
  const outputs: OutputFile[] = []
  const finish = async (doc: PDFDocument, name: string) => {
    outputs.push({ name: `${name}.pdf`, mime: 'application/pdf', bytes: await savePdf(doc) })
  }
  let doc = await PDFDocument.create()
  for (const [i, image] of images.entries()) {
    await addImage(doc, image, layout, nameAmong(files, image))
    if (!merge) {
      await finish(doc, baseName(image.name))
      doc = await PDFDocument.create()
    }
    ctx.progress(i + 1, images.length)
  }
  if (merge) await finish(doc, images.length === 1 ? baseName(images[0]!.name) : 'imagenes')
  return { files: outputs, zipName: 'imagenes.zip', warnings: [] }
}

/** Los píxeles se guardan tal cual, sin volver a comprimirlos. Si es una foto girada, la endereza el PDF. */
async function addImage(doc: PDFDocument, file: InputFile, layout: Layout, fileName: string): Promise<void> {
  const { bytes, orientation } = plainImage(file)
  const image = await (file.mime === 'image/jpeg' ? doc.embedJpg(bytes) : doc.embedPng(bytes)).catch((cause) => {
    throw new AppError(isMemoryError(cause) ? 'memoria' : 'no-valido', { cause, fileName })
  })
  const { page: size, ...box } = place(uprightSize(orientation, image.width, image.height), layout)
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
