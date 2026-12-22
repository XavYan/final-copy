import { useEffect, useRef, useState } from 'preact/hooks'
import { messageFor } from '../core/errors'

interface Props {
  fileName: string
  wrong: boolean
  /** Recibe la contraseña, o null si se prefiere no abrir el archivo. */
  onAnswer(password: string | null): void
}

export function PasswordDialog({ fileName, wrong, onAnswer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [password, setPassword] = useState('')
  useEffect(() => dialog.current!.showModal(), [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="clave-titulo"
      onCancel={(event) => {
        event.preventDefault()
        onAnswer(null)
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (password) onAnswer(password)
        }}
      >
        <h2 id="clave-titulo">{fileName} tiene contraseña</h2>
        <label class="field">
          Contraseña
          <input
            type="password"
            autocomplete="off"
            autofocus
            value={password}
            aria-invalid={wrong}
            aria-describedby={wrong ? 'clave-error' : undefined}
            onInput={(event) => setPassword(event.currentTarget.value)}
          />
        </label>
        {wrong && (
          <p id="clave-error" class="error" role="alert">
            {messageFor('contrasena')}
          </p>
        )}
        <div class="buttons">
          <button type="submit" class="primary" disabled={!password}>
            Abrir
          </button>
          <button type="button" class="secondary" onClick={() => onAnswer(null)}>
            No abrir este archivo
          </button>
        </div>
      </form>
    </dialog>
  )
}
