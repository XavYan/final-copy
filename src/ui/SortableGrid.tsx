import type { ComponentChildren } from 'preact'
import { Icon, icons } from './Icon'
import { useAnnouncer } from './useAnnouncer'
import { useArrange, useReorder } from './useReorder'

export interface SortableItem {
  key: string
  /** Cómo se llama al decir dónde está: «Página 3». */
  title: string
  /** Cómo se llama en sus botones: «la página 3». */
  object: string
  thumbnail: ComponentChildren
  caption: ComponentChildren
}

interface Props {
  label: string
  /** Qué se dice cuando no queda nada. */
  empty: string
  items: SortableItem[]
  onMove(from: number, to: number): void
  onRemove(index: number): void
}

/** Miniaturas que se ordenan arrastrando o con los botones de cada una. */
export function SortableGrid({ label, empty, items, onMove, onRemove }: Props) {
  const [announcer, say] = useAnnouncer()
  const moveTo = (from: number, to: number) => {
    onMove(from, to)
    say(`${items[from]!.title}, posición ${to + 1} de ${items.length}`)
  }
  const drag = useReorder(moveTo)
  const { list, step, remove } = useArrange(items.map((item) => item.key), moveTo, (index) => {
    onRemove(index)
    say(`${items[index]!.title} quitada`)
  })

  return (
    <>
      <ul class="pages with-buttons sortable" aria-label={label} ref={list} tabIndex={-1}>
        {items.length === 0 && <li class="none">{empty}</li>}
        {items.map(({ key, object, thumbnail, caption }, i) => (
          <li key={key} data-key={key} {...drag(i)}>
            <span class="thumbnail">{thumbnail}</span>
            <p class="page-number">{caption}</p>
            <div class="page-buttons">
              <button type="button" class="icon-button" disabled={i === 0} aria-label={`Mover antes ${object}`} onClick={() => step(i, -1)}>
                <Icon path={icons.back} size={20} />
              </button>
              <button
                type="button"
                class="icon-button"
                disabled={i === items.length - 1}
                aria-label={`Mover después ${object}`}
                onClick={() => step(i, 1)}
              >
                <Icon path={icons.forward} size={20} />
              </button>
              <button type="button" class="icon-button" aria-label={`Quitar ${object}`} onClick={() => remove(i)}>
                <Icon path={icons.remove} size={20} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {announcer}
    </>
  )
}
