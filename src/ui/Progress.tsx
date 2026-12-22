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
      {/* Cada cuarto, para no hablar sin parar en los documentos largos. */}
      <p class="hidden-text" role="status">
        {total > 0 ? `${Math.floor((done / total) * 4) * 25} % hecho` : 'En marcha'}
      </p>
      <button type="button" class="secondary" onClick={onCancel}>
        Cancelar
      </button>
    </div>
  )
}
