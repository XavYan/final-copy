import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'

/** No hay nada que elegir: la contraseña se pide al cargar el archivo. */
export type UnlockOptions = Record<string, never>

export const desbloquearPdf: ToolDef<UnlockOptions> = {
  ...infoOf('desbloquear-pdf'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 20,
  runsIn: 'worker',
  actionLabel: 'Desbloquear y descargar',
  defaults: () => ({}),
  validate: () => null,
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
