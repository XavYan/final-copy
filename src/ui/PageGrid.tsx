import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { nameAmong } from '../core/files'
import type { RenderDoc } from '../core/render'
import type { InputFile } from '../core/types'
import { LazyCanvas } from './LazyCanvas'
import { SortableGrid } from './SortableGrid'
import { useAnnouncer } from './useAnnouncer'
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
            <span class="thumbnail">
              <Thumbnail item={item} docs={docs} />
            </span>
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
            <span class="thumbnail">
              <Thumbnail item={{ key: String(page), file, page, rotate: 0 }} docs={docs} />
            </span>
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

interface PreviewProps {
  file: InputFile
  /** Lo que se dibujará en la página, en SVG y con las medidas de lo que se ve. El origen está arriba a la izquierda. */
  overlay(page: number, size: [number, number]): ComponentChildren
  /** Lo añadido queda por debajo de lo que tiene la página. */
  under?: boolean
}

/** Las páginas con lo que se les va a añadir. */
export function PreviewGrid({ file, overlay, under }: PreviewProps) {
  const docs = useRenderDocs([file])
  return (
    <ul class="pages preview">
      {file.pageSizes!.map((size, i) => (
        <li key={i}>
          <span class="thumbnail">
            <Thumbnail item={{ key: String(i), file, page: i + 1, rotate: 0 }} docs={docs} />
            <svg class={`overlay ${under ? 'under' : ''}`} viewBox={`0 0 ${size[0]} ${size[1]}`}>
              {/* Dentro de otro, para que no se vea lo que se sale de la página. */}
              <svg width={size[0]} height={size[1]}>
                {overlay(i + 1, size)}
              </svg>
            </svg>
          </span>
          <p class="page-number">{i + 1}</p>
        </li>
      ))}
    </ul>
  )
}

interface SortablePagesProps {
  files: InputFile[]
  items: Omit<PageItem, 'selected'>[]
  onMove(from: number, to: number): void
  onRemove(index: number): void
}

/** Páginas de uno o varios PDF que se ordenan. */
export function SortablePages({ files, items, onMove, onRemove }: SortablePagesProps) {
  const docs = useRenderDocs(items.map((item) => item.file))
  const several = new Set(items.map((item) => item.file.id)).size > 1
  return (
    <SortableGrid
      label="Páginas"
      empty="Has quitado todas las páginas."
      items={items.map((item) => {
        const source = nameAmong(files, item.file)
        const number = several ? `${item.page} de ${source}` : item.page
        return {
          key: item.key,
          title: `Página ${number}`,
          object: `la página ${number}`,
          thumbnail: <Thumbnail item={item} docs={docs} />,
          caption: (
            <>
              {item.page}
              {several && <span class="source">{source}</span>}
            </>
          ),
        }
      })}
      onMove={onMove}
      onRemove={onRemove}
    />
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
            <span class="thumbnail">
              <Thumbnail item={item} docs={docs} />
            </span>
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
export function useRenderDocs(files: InputFile[]): Docs {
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

export function Thumbnail({ item: { file, page, rotate }, docs }: { item: Omit<PageItem, 'selected'>; docs: Docs }) {
  const draw = async (canvas: HTMLCanvasElement, side: number, signal: AbortSignal) => {
    const doc = await docs(file)
    const [width, height] = await doc.size(page)
    signal.throwIfAborted()
    await doc.draw(page, canvas, side * Math.min(1, width / height), signal)
  }
  return <LazyCanvas draw={draw} source={[file, page]} style={{ transform: `rotate(${rotate}deg)` }} />
}
