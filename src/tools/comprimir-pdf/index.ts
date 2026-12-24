import type { Level } from '../../core/compress'
import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'

export interface CompressOptions {
  level: Level
}

export const comprimirPdf: ToolDef<CompressOptions> = {
  ...infoOf('comprimir-pdf'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 20,
  runsIn: 'worker',
  actionLabel: 'Comprimir y descargar',
  defaults: () => ({ level: 'recomendada' }),
  // Al añadir o quitar un archivo se conserva el nivel, pero no al empezar de cero.
  adapt: (options, files) => (files.length > 0 ? options : { level: 'recomendada' }),
  validate: () => null,
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
