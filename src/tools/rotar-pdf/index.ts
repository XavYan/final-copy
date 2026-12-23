import type { InputFile, ToolDef } from '../../core/types'
import { infoOf } from '../info'

export interface TurnOptions {
  /** Por el `id` de cada archivo, los grados que se añaden a cada página: 0, 90, 180 o 270. */
  turns: Record<string, number[]>
}

const straight = (file: InputFile): number[] => Array(file.pageCount ?? 0).fill(0)

export const rotarPdf: ToolDef<TurnOptions> = {
  ...infoOf('rotar-pdf'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 20,
  runsIn: 'worker',
  actionLabel: 'Rotar y descargar',
  defaults: (files) => ({ turns: Object.fromEntries(files.map((file) => [file.id, straight(file)])) }),
  adapt: ({ turns }, files) => ({
    turns: Object.fromEntries(files.map((file) => [file.id, turns[file.id] ?? straight(file)])),
  }),
  validate: ({ turns }) => (Object.values(turns).flat().some(Boolean) ? null : 'Gira al menos una página.'),
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
