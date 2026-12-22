import { useState } from 'preact/hooks'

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
