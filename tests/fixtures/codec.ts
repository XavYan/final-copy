import { type Canvas, createCanvas, ImageData, loadImage } from '@napi-rs/canvas'
import { codecWith } from '../../src/core/jpegCodec'

/** El mismo código que en la web, con un lienzo que funciona sin navegador. */
export const canvasCodec = codecWith({
  async open(image) {
    if (image.kind === 'jpeg') return { source: (await loadImage(Buffer.from(image.bytes))) as never, close() {} }
    const canvas = createCanvas(image.width, image.height)
    canvas.getContext('2d').putImageData(new ImageData(image.rgba, image.width, image.height), 0, 0)
    return { source: canvas as never, close() {} }
  },
  create: (width, height) => createCanvas(width, height) as never,
  encode: async (canvas, quality) => new Uint8Array((canvas as unknown as Canvas).toBuffer('image/jpeg', Math.round(quality * 100))),
})
