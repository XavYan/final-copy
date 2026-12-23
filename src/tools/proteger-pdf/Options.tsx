import type { OptionsProps } from '../../core/types'
import { FileList } from '../../ui/FileList'
import { PasswordField } from '../../ui/PasswordField'
import { isRestricted, passwordProblem, type ProtectOptions } from './index'

const restrictions = [
  { key: 'print', label: 'No permitir imprimir' },
  { key: 'copy', label: 'No permitir copiar el texto' },
  { key: 'edit', label: 'No permitir editar' },
] as const

/** Mientras se repite bien, aunque falte el final, no se dice nada. */
const mismatch = (password: string, again: string) => (password.startsWith(again) ? undefined : 'No coincide con la de arriba.')

export function Options({ files, value, onChange, onFiles, onPick }: OptionsProps<ProtectOptions>) {
  const change = (next: Partial<ProtectOptions>) => onChange({ ...value, ...next })
  return (
    <>
      <section class="desk" aria-label="Archivos">
        <FileList files={files} onReorder={onFiles} onRemove={(file) => onFiles(files.filter((f) => f !== file))} />
      </section>
      <section class="side" aria-label="Ajustes">
        <PasswordField
          label="Contraseña de apertura"
          value={value.open}
          error={passwordProblem(value.open)}
          onInput={(open) => change({ open })}
        />
        <PasswordField
          label="Repite la contraseña de apertura"
          value={value.openAgain}
          error={mismatch(value.open, value.openAgain)}
          onInput={(openAgain) => change({ openAgain })}
        />
        <p>Si olvidas la contraseña, no se puede recuperar.</p>
        <fieldset class="choices">
          <legend>Restricciones</legend>
          {restrictions.map(({ key, label }) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={value.forbid[key]}
                onChange={(event) => change({ forbid: { ...value.forbid, [key]: event.currentTarget.checked } })}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {isRestricted(value) && (
          <>
            <p>Algunos lectores de PDF ignoran estas restricciones.</p>
            <PasswordField
              label="Contraseña de permisos"
              value={value.owner}
              error={passwordProblem(value.owner)}
              onInput={(owner) => change({ owner })}
            />
            <PasswordField
              label="Repite la contraseña de permisos"
              value={value.ownerAgain}
              error={mismatch(value.owner, value.ownerAgain)}
              onInput={(ownerAgain) => change({ ownerAgain })}
            />
            <p>Quien la sepa podrá quitar las restricciones.</p>
          </>
        )}
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
      </section>
    </>
  )
}
