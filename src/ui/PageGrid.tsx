import { useEffect, useRef, useState } from 'preact/hooks'
import { nameAmong } from '../core/files'
import type { RenderDoc } from '../core/render'
import type { InputFile } from '../core/types'
import { useAnnouncer } from './useAnnouncer'
import { Icon, icons } from './Icon'
import { useArrange, useReorder } from './useReorder'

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

interface PlanProps {
  file: InputFile
  /** Las páginas de cada PDF que saldrá. */
  groups: number[][]
}

/** Enseña en qué PDF acabará cada página, sin poder tocarlas. */
export function PlanGrid({ file, groups }: PlanProps) {
  const docs = useRenderDocs([file])
  const places = new Map<number, number[]>()
  groups.forEach((pages, i) => pages.forEach((page) => places.set(page, [...(places.get(page) ?? []), i + 1])))

  return (
    <ul class="pages plan">
      {Array.from({ length: file.pageCount! }, (_, i) => i + 1).map((page) => {
        const own = places.get(page)
        return (
          <li key={page} data-group={own && (own[0]! % 2 === 1 ? 'odd' : 'even')}>
            <Thumbnail item={{ key: String(page), file, page, rotate: 0 }} docs={docs} />
            <p class="page-number">
              {page}
              {own && groups.length > 1 && <span class="source">PDF {own.join(', ')}</span>}
            </p>
          </li>
        )
      })}
    </ul>
  )
}

interface SortableProps {
  files: InputFile[]
  items: Omit<PageItem, 'selected'>[]
  onMove(from: number, to: number): void
  onRemove(index: number): void
}

/** Páginas que se ordenan arrastrando o con los botones de cada una. */
export function SortableGrid({ files, items, onMove, onRemove }: SortableProps) {
  const docs = useRenderDocs(items.map((item) => item.file))
  const [announcer, say] = useAnnouncer()
  const several = new Set(items.map((item) => item.file.id)).size > 1
  const label = ({ page, file }: SortableProps['items'][number]) => (several ? `${page} de ${nameAmong(files, file)}` : `${page}`)
  const moveTo = (from: number, to: number) => {
    onMove(from, to)
    say(`Página ${label(items[from]!)}, posición ${to + 1} de ${items.length}`)
  }
  const drag = useReorder(moveTo)
  const { list, step, remove } = useArrange(items.map((item) => item.key), moveTo, (index) => {
    onRemove(index)
    say(`Página ${label(items[index]!)} quitada`)
  })

  return (
    <>
      <ul class="pages with-buttons sortable" aria-label="Páginas" ref={list} tabIndex={-1}>
        {items.length === 0 && <li class="none">Has quitado todas las páginas.</li>}
        {items.map((item, i) => (
          <li key={item.key} data-key={item.key} {...drag(i)}>
            <Thumbnail item={item} docs={docs} />
            <p class="page-number">
              {item.page}
              {several && <span class="source">{nameAmong(files, item.file)}</span>}
            </p>
            <div class="page-buttons">
              <button type="button" class="icon-button" disabled={i === 0} aria-label={`Mover antes la página ${label(item)}`} onClick={() => step(i, -1)}>
                <Icon path={icons.back} size={20} />
              </button>
              <button
                type="button"
                class="icon-button"
                disabled={i === items.length - 1}
                aria-label={`Mover después la página ${label(item)}`}
                onClick={() => step(i, 1)}
              >
                <Icon path={icons.forward} size={20} />
              </button>
              <button type="button" class="icon-button" aria-label={`Quitar la página ${label(item)}`} onClick={() => remove(i)}>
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

interface TurnProps {
  /** Con varios archivos en pantalla, el nombre del suyo. */
  fileName?: string
  items: Omit<PageItem, 'selected'>[]
  onTurn(index: number, delta: 90 | -90): void
}

/** Páginas que se giran una a una. */
export function TurnGrid({ fileName, items, onTurn }: TurnProps) {
  const docs = useRenderDocs(items.map((item) => item.file))
  const [announcer, say] = useAnnouncer()
  const turns = [
    [-90, 'izquierda', icons.turnLeft],
    [90, 'derecha', icons.turnRight],
  ] as const
  const label = (page: number) => (fileName ? `${page} de ${fileName}` : `${page}`)
  const turn = (item: TurnProps['items'][number], index: number, delta: 90 | -90) => {
    onTurn(index, delta)
    say(`Página ${label(item.page)}, girada ${(item.rotate + delta + 360) % 360} grados`)
  }

  return (
    <>
      <ul class="pages with-buttons">
        {items.map((item, i) => (
          <li key={item.key} data-turned={item.rotate || undefined}>
            <Thumbnail item={item} docs={docs} />
            <p class="page-number">
              {item.page}
              {item.rotate !== 0 && <span class="turned">{item.rotate}°</span>}
            </p>
            <div class="page-buttons">
              {turns.map(([delta, side, icon]) => (
                <button
                  key={side}
                  type="button"
                  class="icon-button"
                  aria-label={`Girar a la ${side} la página ${label(item.page)}`}
                  onClick={() => turn(item, i, delta)}
                >
                  <Icon path={icon} size={20} />
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {announcer}
    </>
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
export function Thumbnail({ item, docs }: { item: Omit<PageItem, 'selected'>; docs: Docs }) {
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
