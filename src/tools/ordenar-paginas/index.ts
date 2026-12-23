import type { InputFile, ToolDef } from '../../core/types'
import { infoOf } from '../info'

export interface SortOptions {
  /** Las páginas del resultado, en orden. `page` empieza en 1. */
  sequence: { fileId: string; page: number }[]
  /** Archivos cuyas páginas ya se han añadido, para no reponer las que se quitan. */
  added?: string[]
}

const allPages = (files: InputFile[]): SortOptions['sequence'] =>
  files.flatMap((file) => Array.from({ length: file.pageCount ?? 0 }, (_, i) => ({ fileId: file.id, page: i + 1 })))

export const ordenarPaginas: ToolDef<SortOptions> = {
  ...infoOf('ordenar-paginas'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 20,
  runsIn: 'worker',
  actionLabel: 'Ordenar y descargar',
  defaults: (files) => ({ sequence: allPages(files), added: files.map((file) => file.id) }),
  adapt: ({ sequence, added = [] }, files) => ({
    sequence: [
      ...sequence.filter(({ fileId }) => files.some((file) => file.id === fileId)),
      ...allPages(files.filter((file) => !added.includes(file.id))),
    ],
    added: files.map((file) => file.id),
  }),
  validate: ({ sequence }) => (sequence.length === 0 ? 'Deja al menos una página.' : null),
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
