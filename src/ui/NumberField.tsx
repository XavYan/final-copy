import { useState } from 'preact/hooks'
import { TextField } from './TextField'

interface Props {
  label: string
  /** NaN mientras lo escrito no vale. */
  value: number
  limits: readonly [min: number, max: number]
  onChange(value: number): void
}

/** Caja para un número entero. Deja borrarlo y escribir otro. */
export function NumberField({ label, value, limits: [min, max], onChange }: Props) {
  const [typed, setTyped] = useState('')
  const read = (text: string) => {
    const number = /^\s*\d+\s*$/.test(text) ? Number(text) : Number.NaN
    return number >= min && number <= max ? number : Number.NaN
  }
  return (
    <TextField
      label={label}
      inputMode="numeric"
      value={Object.is(read(typed), value) ? typed : String(value)}
      error={Number.isNaN(value) ? `Escribe un número del ${min} al ${max.toLocaleString('es')}.` : undefined}
      onInput={(text) => {
        setTyped(text)
        onChange(read(text))
      }}
    />
  )
}
