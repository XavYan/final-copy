import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'

export interface RemoveOptions {
  /** Páginas que se quitan, desde 1. */
  pages: number[]
  /** Por qué no se entiende lo escrito en la caja. */
  error?: string
}

export const eliminarPaginas: ToolDef<RemoveOptions> = {
  ...infoOf('eliminar-paginas'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 1,
  runsIn: 'worker',
  actionLabel: 'Eliminar y descargar',
  defaults: () => ({ pages: [] }),
  validate: ({ pages, error }, [file]) => {
    if (error) return 'Corrige las páginas escritas.'
    if (pages.length === 0) return 'Marca las páginas que quieres eliminar.'
    if (pages.length >= (file?.pageCount ?? 0)) return 'Deja al menos una página.'
    return null
  },
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
