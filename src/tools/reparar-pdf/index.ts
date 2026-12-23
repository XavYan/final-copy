import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'

/** No hay nada que elegir. */
export type RepairOptions = Record<string, never>

export const repararPdf: ToolDef<RepairOptions> = {
  ...infoOf('reparar-pdf'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 10,
  runsIn: 'worker',
  intake: 'tolerante',
  actionLabel: 'Reparar y descargar',
  defaults: () => ({}),
  validate: () => null,
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
