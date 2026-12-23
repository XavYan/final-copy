import type { ToolDef } from '../../core/types'
import { infoOf } from '../info'

export interface ProtectOptions {
  open: string
  openAgain: string
  owner: string
  ownerAgain: string
  forbid: { print: boolean; copy: boolean; edit: boolean }
}

const defaults = (): ProtectOptions => ({
  open: '',
  openAgain: '',
  owner: '',
  ownerAgain: '',
  forbid: { print: false, copy: false, edit: false },
})

export const isRestricted = ({ forbid }: ProtectOptions) => forbid.print || forbid.copy || forbid.edit

/** Lo que impide usar una contraseña, si hay algo. */
export function passwordProblem(password: string): string | undefined {
  const composed = password.normalize('NFC')
  if (new TextEncoder().encode(composed).length > 127) return 'La contraseña es demasiado larga.'
  // Unos lectores convierten estos símbolos en letras y otros no, así que en alguno no se abriría.
  if (composed.normalize('NFKC') !== composed) return 'La contraseña lleva un símbolo que falla en algunos lectores, como ª, º o ´. Quítalo.'
  return undefined
}

function validate(options: ProtectOptions): string | null {
  const { open, openAgain, owner, ownerAgain } = options
  const restricted = isRestricted(options)
  if (!open && !restricted) return 'Escribe una contraseña de apertura o elige alguna restricción.'
  if (open !== openAgain) return 'Las dos contraseñas de apertura no coinciden.'
  if (restricted) {
    if (!owner) return 'Escribe la contraseña de permisos.'
    if (owner !== ownerAgain) return 'Las dos contraseñas de permisos no coinciden.'
    if (owner === open) return 'La contraseña de permisos tiene que ser distinta de la de apertura.'
  }
  return passwordProblem(open) ?? (restricted ? passwordProblem(owner) : undefined) ?? null
}

export const protegerPdf: ToolDef<ProtectOptions> = {
  ...infoOf('proteger-pdf'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 20,
  runsIn: 'worker',
  actionLabel: 'Proteger y descargar',
  defaults,
  // Al añadir o quitar un archivo se conserva lo escrito, pero no al empezar de cero.
  adapt: (options, files) => (files.length > 0 ? options : defaults()),
  validate,
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
