import { useEffect, useRef, useState } from 'preact/hooks'
import type { RenderDoc } from '../core/render'
import type { InputFile } from '../core/types'
import { Icon, icons } from './Icon'

export interface PageItem {
  key: string
  file: InputFile
  /** Desde 1. */
  page: number
  /** Giro añadido, en grados. */
  rotate: number
  selected: boolean
}

interface Props {
  items: PageItem[]
  /** Qué significa marcar una página. */
  mark: 'remove' | 'keep'
  onToggle(item: PageItem): void
  /** Con Mayúsculas: marca desde la última página pulsada hasta esta. */
  onRange(items: PageItem[]): void
}

export function PageGrid({ items, mark, onToggle, onRange }: Props) {
  const docs = useRenderDocs(items.map((item) => item.file))
  const last = useRef<string | null>(null)

  const press = (item: PageItem, index: number, shift: boolean) => {
    const from = items.findIndex((other) => other.key === last.current)
    if (shift && from >= 0) onRange(items.slice(Math.min(from, index), Math.max(from, index) + 1))
    else onToggle(item)
    last.current = item.key
  }

  return (
    <ul class={`pages mark-${mark}`}>
      {items.map((item, i) => (
        <li key={item.key}>
          <button
            type="button"
            class="page"
            aria-pressed={item.selected}
            aria-label={`Página ${item.page}`}
            onClick={(event) => press(item, i, event.shiftKey)}
          >
            <Thumbnail item={item} docs={docs} />
            <span class="page-number">
              {item.selected && <Icon path={mark === 'remove' ? icons.remove : icons.check} size={18} />}
              {item.page}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

type Docs = (file: InputFile) => Promise<RenderDoc>

/** Abre cada archivo una sola vez y lo cierra cuando deja de usarse. */
function useRenderDocs(files: InputFile[]): Docs {
  const open = useRef(new Map<string, Promise<RenderDoc>>())
  const close = (id: string) => {
    open.current.get(id)?.then((doc) => doc.close(), () => {})
    open.current.delete(id)
  }
  const used = new Set(files.map((file) => file.id))
  useEffect(() => {
    for (const id of [...open.current.keys()]) if (!used.has(id)) close(id)
  }, [[...used].join()])
  useEffect(() => () => [...open.current.keys()].forEach(close), [])

  return (file) => {
    let doc = open.current.get(file.id)
    if (!doc) {
      doc = import('../core/render').then((render) => render.openForRender(file))
      open.current.set(file.id, doc)
    }
    return doc
  }
}

/** Solo tiene un lienzo mientras está cerca de la pantalla, para no agotar la memoria. */
export function Thumbnail({ item, docs }: { item: PageItem; docs: Docs }) {
  const box = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting), { rootMargin: '160px' })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    const target = canvas.current!
    const controller = new AbortController()
    const draw = async () => {
      const doc = await docs(item.file)
      const [width, height] = await doc.size(item.page)
      controller.signal.throwIfAborted()
      const side = box.current!.clientWidth * Math.min(devicePixelRatio, 2)
      await doc.draw(item.page, target, side * Math.min(1, width / height), controller.signal)
      target.dataset.drawn = ''
    }
    draw().catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => {
      controller.abort()
      // Safari en iPhone no libera la memoria del lienzo hasta que mide cero.
      target.width = target.height = 0
    }
  }, [near, item.file, item.page])

  return (
    <span class="thumbnail" ref={box}>
      {near && !failed && <canvas ref={canvas} style={{ transform: `rotate(${item.rotate}deg)` }} />}
      {failed && 'Sin vista previa'}
    </span>
  )
}
