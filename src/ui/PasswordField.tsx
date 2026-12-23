import { useId, useState } from 'preact/hooks'

interface Props {
  label: string
  value: string
  error?: string
  onInput(text: string): void
}

/** Caja para escribir una contraseña nueva, con un botón para verla. */
export function PasswordField({ label, value, error, onInput }: Props) {
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    <div>
      <div class="password">
        <label class="field">
          {label}
          <input
            type={(shown ? 'text' : 'password') as 'password'}
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            value={value}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? id : undefined}
            onInput={(event) => onInput(event.currentTarget.value)}
          />
        </label>
        <button type="button" class="secondary" aria-label={`Mostrar: ${label}`} aria-pressed={shown} onClick={() => setShown(!shown)}>
          Mostrar
        </button>
      </div>
      <p id={id} class="field-error" role="alert">
        {error}
      </p>
    </div>
  )
}
