interface Props<T extends string> {
  legend: string
  /** De izquierda a derecha y de arriba abajo, en filas de tres. */
  options: [T, string][]
  value: T
  onChange(value: T): void
}

/** Una página en pequeño, donde se pulsa el sitio. Con el teclado se recorre con las flechas. */
export function PositionPicker<T extends string>({ legend, options, value, onChange }: Props<T>) {
  return (
    <fieldset class="positions">
      <legend>{legend}</legend>
      <div>
        {options.map(([id, label]) => (
          <label key={id} title={label}>
            <input type="radio" name={legend} aria-label={label} checked={id === value} onChange={() => onChange(id)} />
          </label>
        ))}
      </div>
    </fieldset>
  )
}
