import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'
import type { SplitOptions } from './plan'

/** `error` dice por qué no se entiende lo escrito. */
export type SplitValue = SplitOptions & { error?: string }

export const dividirPdf: ToolDef<SplitValue> = {
  ...infoOf('dividir-pdf'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 1,
  runsIn: 'worker',
  actionLabel: 'Dividir y descargar',
  defaults: () => ({ mode: 'rangos', ranges: [], merge: false }),
  validate: (options, [file]) => {
    if (options.error) return 'Corrige lo que has escrito.'
    if (options.mode === 'rangos' && options.ranges.length === 0) return 'Escribe al menos un rango.'
    if (options.mode === 'paginas' && options.pages.length === 0) return 'Marca al menos una página.'
    if (options.mode === 'cada') {
      if (!options.every) return 'Escribe cuántas páginas tendrá cada PDF.'
      if (options.every >= (file?.pageCount ?? 0)) return 'Escribe menos páginas de las que tiene el documento.'
    }
    if (options.mode === 'tamano') {
      if (!options.maxBytes) return 'Escribe el tamaño máximo.'
      if (options.maxBytes >= (file?.bytes.length ?? 0)) return 'El documento ya ocupa menos de ese tamaño.'
    }
    return null
  },
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
