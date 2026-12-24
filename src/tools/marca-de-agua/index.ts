import { letterProblem } from '../../core/letters'
import { allPages } from '../../core/pageRanges'
import type { InputFile, ToolDef } from '../../core/types'
import { infoOf } from '../info'
import type { WatermarkOptions } from './layout'

export const limits = { size: [6, 300], width: [5, 100], text: 100 } as const

const defaults = ([file]: InputFile[]): WatermarkOptions => ({
  kind: 'texto',
  text: 'BORRADOR',
  letter: 'helvetica',
  size: 60,
  color: '#4d5b63',
  image: null,
  width: 40,
  position: 'centro-centro',
  mosaic: false,
  opacity: 0.25,
  turn: 45,
  pages: allPages(file?.pageCount ?? 0),
  layer: 'encima',
})

/** Lo que impide dibujar la marca, si hay algo. */
export function markProblem({ kind, text, size, image, width }: WatermarkOptions): string | null {
  if (kind === 'imagen') {
    if (!image) return 'Elige una imagen JPG o PNG.'
    return Number.isNaN(width) ? 'Corrige el ancho de la imagen.' : null
  }
  if (text.trim() === '') return 'Escribe el texto de la marca.'
  if (text.length > limits.text) return `El texto puede tener ${limits.text} caracteres como máximo.`
  return letterProblem(text) ?? (Number.isNaN(size) ? 'Corrige el tamaño de la letra.' : null)
}

export const marcaDeAgua: ToolDef<WatermarkOptions> = {
  ...infoOf('marca-de-agua'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 1,
  runsIn: 'worker',
  actionLabel: 'Poner la marca y descargar',
  defaults,
  // Con otro archivo se conserva la marca, pero no al empezar de cero.
  adapt: (options, files) => (files.length > 0 ? { ...options, pages: allPages(files[0]!.pageCount!), pagesError: undefined } : defaults([])),
  validate: (options) => {
    if (options.pagesError) return 'Corrige las páginas escritas.'
    return markProblem(options) ?? (options.pages.length === 0 ? 'Elige al menos una página.' : null)
  },
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
