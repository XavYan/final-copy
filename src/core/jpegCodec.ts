import type { SourceImage } from './imageData'

/**
 * Guarda una imagen en JPG con las medidas dadas, que nunca son mayores que las
 * suyas. Los tonos de `mask` dicen cuánto se ve cada parte, de negro a blanco.
 */
export type JpegCodec = (image: SourceImage, width: number, height: number, quality: number, mask?: SourceImage) => Promise<Uint8Array>

type Drawable = ImageBitmap | OffscreenCanvas

/** Lo que pone el navegador. */
export interface CanvasKit {
  open(image: SourceImage): Promise<{ source: Drawable; close(): void }>
  create(width: number, height: number): OffscreenCanvas
  encode(canvas: OffscreenCanvas, quality: number): Promise<Uint8Array>
}

/** Usa solo lo que hay también fuera de la página, para que la herramienta se pueda cancelar. */
export const canvasCodec = codecWith({
  async open(image) {
    const bitmap = await createImageBitmap(
      image.kind === 'jpeg'
        ? new Blob([image.bytes as BlobPart], { type: 'image/jpeg' })
        : new ImageData(image.rgba as Uint8ClampedArray<ArrayBuffer>, image.width, image.height),
    )
    return { source: bitmap, close: () => bitmap.close() }
  },
  create: (width, height) => new OffscreenCanvas(width, height),
  async encode(canvas, quality) {
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality })
    return new Uint8Array(await blob.arrayBuffer())
  },
})

export function codecWith({ open, create, encode }: CanvasKit): JpegCodec {
  const use = async <T>(image: SourceImage, draw: (source: Drawable) => T): Promise<T> => {
    const { source, close } = await open(image)
    try {
      return draw(source)
    } finally {
      close()
    }
  }

  const paint = (source: Drawable, width: number, height: number): OffscreenCanvas => {
    const canvas = create(width, height)
    const context = contextOf(canvas)
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, width, height)
    return canvas
  }

  /** La mitad, o las medidas dadas si están más cerca. De una vez, algunos navegadores se saltarían píxeles. */
  const halve = (source: Drawable, width: number, height: number) =>
    paint(source, Math.max(width, Math.ceil(source.width / 2)), Math.max(height, Math.ceil(source.height / 2)))

  const shrink = (canvas: OffscreenCanvas, width: number, height: number): OffscreenCanvas => {
    let result = canvas
    while (result.width > width || result.height > height) {
      const larger = result
      result = halve(larger, width, height)
      release(larger)
    }
    return result
  }

  /** La imagen con lo que no se ve transparente de verdad. */
  const cutOut = async (image: SourceImage, mask: SourceImage): Promise<OffscreenCanvas> => {
    const { width, height } = image
    const canvas = await use(image, (source) => paint(source, width, height))
    const shape = await use(mask, (source) => paint(source, width, height))
    checkPainted(canvas)
    checkPainted(shape)
    const context = contextOf(shape)
    const pixels = context.getImageData(0, 0, width, height)
    for (let i = 0; i < pixels.data.length; i += 4) pixels.data[i + 3] = pixels.data[i]!
    context.putImageData(pixels, 0, 0)
    contextOf(canvas).globalCompositeOperation = 'destination-in'
    contextOf(canvas).drawImage(shape, 0, 0)
    release(shape)
    return canvas
  }

  /**
   * Extiende los colores que se ven por debajo de lo transparente. Si no, al
   * reducir se mezclaría con ellos el color oculto, que suele ser negro o blanco.
   */
  const spread = (canvas: OffscreenCanvas): OffscreenCanvas => {
    const { width, height } = canvas
    const result = create(width, height)
    const context = contextOf(result)
    if (width === 1 && height === 1) {
      const [r, g, b] = contextOf(canvas).getImageData(0, 0, 1, 1).data
      context.fillStyle = `rgb(${r} ${g} ${b})`
      context.fillRect(0, 0, 1, 1)
      return result
    }
    const half = halve(canvas, 1, 1)
    const under = spread(half)
    context.drawImage(under, 0, 0, width, height)
    release(half, under)
    // Varias veces, para que en los bordes mande el color propio y no el de alrededor.
    for (let i = 0; i < 8; i++) context.drawImage(canvas, 0, 0)
    return result
  }

  return async (image, width, height, quality, mask) => {
    let canvas: OffscreenCanvas
    if (mask) {
      const visible = shrink(await cutOut(image, mask), width, height)
      canvas = spread(visible)
      release(visible)
    } else {
      canvas = shrink(await use(image, (source) => halve(source, width, height)), width, height)
    }
    checkPainted(canvas)
    const bytes = await encode(canvas, quality)
    release(canvas)
    return bytes
  }
}

function contextOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se puede dibujar la imagen')
  return context
}

/** Si el lienzo es demasiado grande, Safari no dibuja nada y no avisa. */
function checkPainted(canvas: OffscreenCanvas): void {
  const [, , , alpha] = contextOf(canvas).getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data
  if (alpha !== 255) throw new Error('El lienzo está vacío')
}

/** Sin esto, Safari guarda la memoria de cada lienzo hasta que quiere. */
function release(...canvases: OffscreenCanvas[]): void {
  for (const canvas of canvases) canvas.width = canvas.height = 0
}
