import type { OptionsProps } from '../../core/types'
import { SortableGrid } from '../../ui/PageGrid'
import { move } from '../../ui/useReorder'
import { ordenarPaginas, type SortOptions } from './index'

export function Options({ files, value, onChange, onPick }: OptionsProps<SortOptions>) {
  const { sequence } = value
  const change = (next: SortOptions['sequence']) => onChange({ ...value, sequence: next })
  const initial = ordenarPaginas.defaults(files)
  const untouched =
    sequence.length === initial.sequence.length &&
    sequence.every(({ fileId, page }, i) => fileId === initial.sequence[i]!.fileId && page === initial.sequence[i]!.page)

  return (
    <>
      <section class="desk" aria-label="Páginas">
        <SortableGrid
          items={sequence.map(({ fileId, page }) => ({
            key: `${fileId}-${page}`,
            file: files.find((file) => file.id === fileId)!,
            page,
            rotate: 0,
          }))}
          onMove={(from, to) => change(move(sequence, from, to))}
          onRemove={(index) => change(sequence.filter((_, i) => i !== index))}
        />
      </section>
      <section class="side" aria-label="Ajustes">
        <p>
          <span class="drag-hint">Arrastra las páginas a su sitio o usa sus flechas.</span>
          <span class="touch-hint">Mueve las páginas con sus flechas.</span>
        </p>
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
        <button type="button" class="secondary" disabled={untouched} onClick={() => onChange(initial)}>
          Restablecer
        </button>
      </section>
    </>
  )
}
