import { SafeButton } from './SafeButton'

interface Props {
  done: number
  total: number
  onCancel(): void
}

export function Progress({ done, total, onCancel }: Props) {
  return (
    <div class="progress">
      <label>
        {total > 0 ? `Paso ${Math.min(done + 1, total)} de ${total}` : 'Preparando'}
        <progress max={total || undefined} value={total ? done : undefined} />
      </label>
      <SafeButton class="secondary" onClick={onCancel} buttonRef={(button) => button?.focus()}>
        Cancelar
      </SafeButton>
    </div>
  )
}

/** Lo que oye quien usa un lector de pantalla. Cada cuarto, para no hablar sin parar. */
export function spokenProgress(done: number, total: number): string {
  return total > 0 ? `${Math.floor((done / total) * 4) * 25} % hecho` : 'En marcha'
}
