import type { PDFDocumentProxy } from 'pdfjs-dist'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { InputFile } from './types'

GlobalWorkerOptions.workerSrc = workerUrl

const assets = new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href).href

export interface RenderDoc {
  pageCount: number
  /** Ancho y alto en puntos, tal como se ve la página. */
  size(page: number): Promise<[number, number]>
  /** Dibuja una página (desde 1) en el lienzo. Si se cancela, falla con un AbortError. */
  draw(page: number, canvas: HTMLCanvasElement, widthPx: number, signal: AbortSignal): Promise<void>
  close(): void
}

export async function openPdfJs(file: InputFile): Promise<PDFDocumentProxy> {
  return getDocument({
    // PDF.js se queda con los bytes que recibe.
    data: file.bytes.slice(),
    password: file.password,
    cMapUrl: `${assets}cmaps/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
    verbosity: 0,
  }).promise
}

export async function openForRender(file: InputFile): Promise<RenderDoc> {
  const doc = await openPdfJs(file)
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
    close: () => void doc.loadingTask.destroy(),
  }
}
