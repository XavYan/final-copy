import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'

export interface JpgOptions {
  /** Cada página entera, o las imágenes que hay dentro. */
  mode: 'paginas' | 'imagenes'
  quality: 'normal' | 'alta'
}

export const pdfAJpg: ToolDef<JpgOptions> = {
  ...infoOf('pdf-a-jpg'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 10,
  runsIn: 'page',
  actionLabel: 'Convertir y descargar',
  defaults: () => ({ mode: 'paginas', quality: 'normal' }),
  adapt: (options) => options,
  validate: () => null,
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
