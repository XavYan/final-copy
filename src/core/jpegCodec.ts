import type { SourceImage } from './imageData'

/** Guarda una imagen en JPG con las medidas dadas, que nunca son mayores que las suyas. */
export type JpegCodec = (image: SourceImage, width: number, height: number, quality: number) => Promise<Uint8Array>

/** Usa solo lo que hay también fuera de la página, para que la herramienta se pueda cancelar. */
export const canvasCodec: JpegCodec = async (image, width, height, quality) => {
  const source =
    image.kind === 'jpeg'
      ? new Blob([image.bytes as BlobPart], { type: 'image/jpeg' })
      : new ImageData(image.rgba as Uint8ClampedArray<ArrayBuffer>, image.width, image.height)
  const bitmap = await createImageBitmap(source)
  let canvas: OffscreenCanvas
  try {
    canvas = paint(bitmap, Math.max(width, Math.ceil(bitmap.width / 2)), Math.max(height, Math.ceil(bitmap.height / 2)))
  } finally {
    bitmap.close()
  }
  // De mitad en mitad, porque algunos navegadores se saltan píxeles si reducen mucho de una vez.
  while (canvas.width > width || canvas.height > height) {
    const larger = canvas
    canvas = paint(larger, Math.max(width, Math.ceil(larger.width / 2)), Math.max(height, Math.ceil(larger.height / 2)))
    larger.width = larger.height = 0
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality })
  canvas.width = canvas.height = 0
  return new Uint8Array(await blob.arrayBuffer())
}

function paint(source: ImageBitmap | OffscreenCanvas, width: number, height: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se puede dibujar la imagen')
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  // Si el lienzo es demasiado grande, Safari no dibuja nada y no avisa.
  if (context.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) throw new Error('El lienzo está vacío')
  return canvas
}
