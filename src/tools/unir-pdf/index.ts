import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'

export interface JoinOptions {
  /** Los `id` de los archivos, en el orden en que se unen. */
  order: string[]
}

export const unirPdf: ToolDef<JoinOptions> = {
  ...infoOf('unir-pdf'),
  accept: ['application/pdf'],
  minFiles: 2,
  maxFiles: 100,
  runsIn: 'worker',
  actionLabel: 'Unir y descargar',
  defaults: (files) => ({ order: files.map((file) => file.id) }),
  adapt: (_options, files) => ({ order: files.map((file) => file.id) }),
  validate: ({ order }) => (order.length < 2 ? 'Añade al menos dos PDF para unirlos.' : null),
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
