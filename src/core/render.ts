import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { getDocument, GlobalWorkerOptions, ImageKind, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { AppError } from './errors'
import type { InputFile } from './types'

GlobalWorkerOptions.workerSrc = workerUrl

const assets = new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href).href

export interface RenderDoc {
  pageCount: number
  /** Ancho y alto en puntos, tal como se ve la página. */
  size(page: number): Promise<[number, number]>
  /** Dibuja una página (desde 1) en el lienzo. Si se cancela, falla con un AbortError. */
  draw(page: number, canvas: HTMLCanvasElement, widthPx: number, signal: AbortSignal): Promise<void>
  /** Convierte una página en un JPG con fondo blanco. Si es demasiado grande, la reduce. */
  toJpg(page: number, dpi: number, quality: number): Promise<{ bytes: Uint8Array; reduced: boolean }>
  /** Las imágenes que lleva dentro una página, en JPG. */
  images(page: number, quality: number): Promise<PageImages>
  close(): void
}

export interface PageImages {
  /** Dos imágenes iguales tienen la misma `key`. */
  images: { key: string; bytes: Uint8Array; reduced: boolean }[]
  /** Alguna no se pudo leer. */
  damaged: boolean
}

/** Los lienzos mayores fallan en algunos navegadores, sobre todo en el iPhone. */
const maxPixels = 16_777_216
const maxSide = 16_384

export async function openPdfJs(file: InputFile, rawImages = false): Promise<PDFDocumentProxy> {
  return getDocument({
    // PDF.js se queda con los bytes que recibe.
    data: file.bytes.slice(),
    password: file.password,
    cMapUrl: `${assets}cmaps/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
    verbosity: 0,
    // Así las imágenes llegan siempre como píxeles, sea cual sea el navegador.
    ...(rawImages && { isOffscreenCanvasSupported: false, isImageDecoderSupported: false }),
  }).promise
}

export async function openForRender(file: InputFile, { rawImages = false } = {}): Promise<RenderDoc> {
  const doc = await openPdfJs(file, rawImages)
  return {
    pageCount: doc.numPages,
    async size(pageNumber) {
      const { width, height } = (await doc.getPage(pageNumber)).getViewport({ scale: 1 })
      return [width, height]
    },
    async draw(pageNumber, canvas, widthPx, signal) {
      const page = await doc.getPage(pageNumber)
      signal.throwIfAborted()
      const { width } = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: widthPx / width })
      canvas.width = Math.max(1, Math.round(viewport.width))
      canvas.height = Math.max(1, Math.round(viewport.height))
      const task = page.render({ canvas, viewport })
      const cancel = () => task.cancel()
      signal.addEventListener('abort', cancel)
      try {
        await task.promise
        page.cleanup()
      } catch (error) {
        signal.throwIfAborted()
        throw error
      } finally {
        signal.removeEventListener('abort', cancel)
      }
    },
    async toJpg(pageNumber, dpi, quality) {
      const page = await doc.getPage(pageNumber)
      const wanted = page.getViewport({ scale: dpi / 72 })
      const shrink = shrinkFor(wanted.width, wanted.height)
      const viewport = shrink < 1 ? page.getViewport({ scale: (dpi / 72) * shrink }) : wanted
      const fit = shrink < 1 ? Math.floor : Math.round
      try {
        const bytes = await paintJpg(fit(viewport.width), fit(viewport.height), quality, async (canvas) => {
          await renderUnseen(page, canvas, viewport)
        })
        return { bytes, reduced: shrink < 1 }
      } finally {
        page.cleanup()
      }
    },
    async images(pageNumber, quality) {
      const page = await doc.getPage(pageNumber)
      try {
        const found: PageImages['images'] = []
        const raw = await rawImagesOf(page)
        for (const image of raw.images) {
          const shrink = shrinkFor(image.width, image.height)
          const [width, height] = [image.width, image.height].map((side) => Math.max(1, Math.floor(side * shrink))) as [number, number]
          const bytes = await paintJpg(width, height, quality, async (_, context) => {
            const resize = shrink < 1 ? ({ resizeWidth: width, resizeHeight: height, resizeQuality: 'high' } as const) : {}
            const bitmap = await createImageBitmap(toImageData(image), resize)
            context.drawImage(bitmap, 0, 0)
            bitmap.close()
          })
          const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
          found.push({ key: new Uint8Array(hash).join(), bytes, reduced: shrink < 1 })
        }
        return { images: found, damaged: raw.damaged }
      } finally {
        page.cleanup()
      }
    },
    close: () => void doc.loadingTask.destroy(),
  }
}

const shrinkFor = (width: number, height: number) =>
  Math.min(1, Math.sqrt(maxPixels / (width * height)), maxSide / Math.max(width, height))

/**
 * Dibuja una página aunque la pestaña esté oculta. PDF.js espera al siguiente
 * refresco de pantalla entre un tramo y otro, y en una pestaña oculta no llega.
 */
async function renderUnseen(page: PDFPageProxy, canvas: HTMLCanvasElement, viewport: PageViewport): Promise<void> {
  const task = page.render({ canvas, viewport })
  // Es un detalle interno de PDF.js; una prueba avisa si deja de servir.
  Object.assign(task._internalRenderTask!, { _useRequestAnimationFrame: false })
  // Entre tramos se cede el paso, para que la pantalla siga respondiendo.
  const { port1, port2 } = new MessageChannel()
  let next = () => {}
  port1.onmessage = () => next()
  task.onContinue = (go: () => void) => {
    next = go
    port2.postMessage(null)
  }
  try {
    await task.promise
  } finally {
    port1.close()
  }
}

/** Dibuja sobre blanco y devuelve el JPG. Suelta el lienzo al terminar. */
async function paintJpg(
  width: number,
  height: number,
  quality: number,
  paint: (canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) => Promise<void>,
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  try {
    const context = canvas.getContext('2d')
    if (!context) throw new AppError('memoria')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    await paint(canvas, context)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob) throw new AppError('memoria')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    canvas.width = canvas.height = 0
  }
}

interface RawImage {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
  /** Uno de los `ImageKind` de PDF.js. Las plantillas de un solo color no lo llevan. */
  kind?: number
}

interface Operators {
  fnArray: number[]
  argsArray: any[]
}

/** Las imágenes de una página, sin repetir y sin los adornos de menos de 16 píxeles. */
async function rawImagesOf(page: PDFPageProxy): Promise<{ images: RawImage[]; damaged: boolean }> {
  const lookup = (id: string) =>
    new Promise<RawImage | null>((resolve) => (id.startsWith('g_') ? page.commonObjs : page.objs).get(id, resolve))
  const found = new Map<unknown, RawImage>()
  let damaged = false
  const visit = async ({ fnArray, argsArray }: Operators): Promise<void> => {
    for (const [i, op] of fnArray.entries()) {
      const [first, , pattern] = argsArray[i] ?? []
      let image: RawImage | null
      if (op === OPS.paintImageXObject || op === OPS.paintImageXObjectRepeat) {
        if (found.has(first)) continue
        image = await lookup(first)
      } else if (op === OPS.paintInlineImageXObject) {
        image = first
      } else if (op === OPS.paintImageMaskXObject || op === OPS.paintImageMaskXObjectRepeat) {
        // Muchos escaneados en blanco y negro son plantillas de tinta negra.
        const data = typeof first.data === 'string' ? await lookup(first.data) : first
        image = data && { ...data, width: first.width, height: first.height }
      } else {
        // Un fondo que se repite guarda su imagen en un dibujo aparte.
        if (first === 'TilingPattern') await visit(pattern)
        continue
      }
      if (!image?.data) damaged = true
      else if (image.width >= 16 && image.height >= 16) found.set(typeof first === 'string' ? first : image.data, image)
    }
  }
  await visit(await page.getOperatorList())
  return { images: [...found.values()], damaged }
}

function toImageData({ width, height, data, kind }: RawImage): ImageData {
  const result = new ImageData(width, height)
  const pixels = new Uint32Array(result.data.buffer)
  if (kind === ImageKind.RGBA_32BPP) {
    result.data.set(data.subarray(0, result.data.length))
  } else if (kind === ImageKind.RGB_24BPP) {
    for (let i = 0, at = 0; i < pixels.length; i++, at += 3) {
      pixels[i] = 0xff000000 | (data[at + 2]! << 16) | (data[at + 1]! << 8) | data[at]!
    }
  } else {
    // Un bit por píxel, con cada fila en bytes completos.
    const rowBytes = (width + 7) >> 3
    for (let i = 0; i < pixels.length; i++) {
      const x = i % width
      const row = (i - x) / width
      const bit = (data[row * rowBytes + (x >> 3)]! >> (7 - (x & 7))) & 1
      pixels[i] = bit ? 0xffffffff : 0xff000000
    }
  }
  return result
}
