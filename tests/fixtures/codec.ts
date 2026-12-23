import { createCanvas, loadImage } from '@napi-rs/canvas'
import type { JpegCodec } from '../../src/core/jpegCodec'

/** Hace en las pruebas lo que en la web hace el lienzo del navegador. */
export const canvasCodec: JpegCodec = async (image, width, height, quality) => {
  const canvas = createCanvas(width, height)
  const context = canvas.getContext('2d')
  context.imageSmoothingQuality = 'high'
  if (image.kind === 'jpeg') context.drawImage(await loadImage(Buffer.from(image.bytes)), 0, 0, width, height)
  else {
    const source = createCanvas(image.width, image.height)
    const pixels = source.getContext('2d')
    const data = pixels.createImageData(image.width, image.height)
    data.data.set(image.rgba)
    pixels.putImageData(data, 0, 0)
    context.drawImage(source, 0, 0, width, height)
  }
  return new Uint8Array(canvas.toBuffer('image/jpeg', Math.round(quality * 100)))
}
