import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'
import type { Layout } from './layout'

export interface ImagesOptions extends Layout {
  /** Los `id` de las imágenes, en orden. */
  order: string[]
  /** Todas en un solo PDF. */
  merge: boolean
}

export const jpgAPdf: ToolDef<ImagesOptions> = {
  ...infoOf('jpg-a-pdf'),
  accept: ['image/jpeg', 'image/png'],
  minFiles: 1,
  maxFiles: 100,
  runsIn: 'worker',
  actionLabel: 'Convertir y descargar',
  defaults: (files) => ({ order: files.map((file) => file.id), orientation: 'vertical', size: 'a4', margin: 20, merge: true }),
  adapt: (options, files) => ({ ...options, order: files.map((file) => file.id) }),
  validate: ({ order }) => (order.length === 0 ? 'Añade al menos una imagen.' : null),
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
