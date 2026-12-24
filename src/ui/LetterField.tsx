import { type Letter, letterNames } from '../core/letters'

export function LetterField({ value, onChange }: { value: Letter; onChange(value: Letter): void }) {
  return (
    <label class="field">
      Letra
      <select value={value} onChange={(event) => onChange(event.currentTarget.value as Letter)}>
        {letterNames.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
