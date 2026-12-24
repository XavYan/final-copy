import type { InputFile, ToolDef } from '../../core/types'
import { infoOf } from '../info'
import { type Cut, isValidCut, isWhole, noCut } from './area'

export interface CropOptions {
  scope: 'todas' | 'una'
  /** La que se ve al marcar el área, desde 1. Con «una», la única que se recorta. */
  page: number
  /** Con algo mal escrito en un lado, ese lado es NaN. */
  cut: Cut
}

export const recortarPdf: ToolDef<CropOptions> = {
  ...infoOf('recortar-pdf'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 1,
  runsIn: 'worker',
  actionLabel: 'Recortar y descargar',
  defaults: (_: InputFile[]) => ({ scope: 'todas', page: 1, cut: noCut }),
  validate({ cut }) {
    if (!isValidCut(cut)) return 'Corrige los márgenes escritos.'
    return isWhole(cut) ? 'Marca la parte de la página que quieres conservar.' : null
  },
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
