interface Props<T extends string | number> {
  legend: string
  options: [T, string][]
  value: T
  onChange(value: T): void
}

/** Pocas opciones cortas, una al lado de otra. */
export function Segments<T extends string | number>({ legend, options, value, onChange }: Props<T>) {
  return (
    <fieldset class="tabs">
      <legend>{legend}</legend>
      {options.map(([id, label]) => (
        <label key={id}>
          <input type="radio" name={legend} checked={id === value} onChange={() => onChange(id)} />
          {label}
        </label>
      ))}
    </fieldset>
  )
}
