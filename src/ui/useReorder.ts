import { useLayoutEffect, useRef, useState } from 'preact/hooks'

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item!)
  return next
}

/** Reordena una lista arrastrando con el ratón. Quien la use debe ofrecer también botones. */
export function useReorder(onMove: (from: number, to: number) => void) {
  const [from, setFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const stop = () => {
    setFrom(null)
    setOver(null)
  }
  return (index: number) => ({
    draggable: true,
    'data-dragging': from === index || undefined,
    'data-over': (from !== null && over === index && from !== index) || undefined,
    onDragStart: (event: DragEvent) => {
      setFrom(index)
      event.dataTransfer!.effectAllowed = 'move'
      // Firefox no empieza a arrastrar si no se guarda algún dato.
      event.dataTransfer!.setData('text/plain', '')
    },
    onDragOver: (event: DragEvent) => {
      if (from === null) return
      event.preventDefault()
      setOver(index)
    },
    onDrop: (event: DragEvent) => {
      if (from === null) return
      event.preventDefault()
      if (from !== index) onMove(from, index)
      stop()
    },
    onDragEnd: stop,
  })
}

/**
 * Botones para mover y quitar elementos de una lista. El foco sigue al elemento
 * que se mueve, y en el acto, para poder pulsar muy seguido.
 *
 * La lista lleva `ref={list}`, y cada elemento `data-key` y tres botones en este
 * orden: hacia el principio, hacia el final y quitar.
 */
export function useArrange(keys: string[], onMove: (from: number, to: number) => void, onRemove: (index: number) => void) {
  const list = useRef<HTMLUListElement>(null)
  const moved = useRef<{ key: string; step: 1 | -1 } | null>(null)
  const removed = useRef<number | null>(null)

  useLayoutEffect(() => {
    const buttons = (key: string) => [
      ...list.current!.querySelectorAll<HTMLButtonElement>(`[data-key="${key}"] button`),
    ]
    if (moved.current) {
      const [first, second] = buttons(moved.current.key)
      const wanted = moved.current.step === -1 ? [first, second] : [second, first]
      wanted.find((button) => button && !button.disabled)?.focus()
      moved.current = null
    }
    if (removed.current !== null) {
      const next = keys[Math.min(removed.current, keys.length - 1)]
      if (next) buttons(next).at(-1)?.focus()
      else list.current!.focus()
      removed.current = null
    }
  }, [keys.join()])

  return {
    list,
    step(index: number, step: 1 | -1) {
      moved.current = { key: keys[index]!, step }
      onMove(index, index + step)
    },
    remove(index: number) {
      removed.current = index
      onRemove(index)
    },
  }
}
