import { useId } from 'preact/hooks'

interface Props {
  label: string
  value: string
  placeholder: string
  inputMode?: 'text' | 'numeric' | 'decimal'
  error?: string
  onInput(text: string): void
}

/** Una caja de texto que dice debajo qué está mal escrito. */
export function TextField({ label, value, placeholder, inputMode, error, onInput }: Props) {
  const id = useId()
  return (
    <div>
      <label class="field">
        {label}
        <input
          type="text"
          autocomplete="off"
          inputMode={inputMode}
          placeholder={placeholder}
          value={value}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? id : undefined}
          onInput={(event) => onInput(event.currentTarget.value)}
        />
      </label>
      <p id={id} class="field-error" role="alert">
        {error}
      </p>
    </div>
  )
}
