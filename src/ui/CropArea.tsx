import { useRef } from 'preact/hooks'
import type { InputFile } from '../core/types'
import { type Corner, type Cut, drawn, isWhole, moved, type Point, resized } from '../tools/recortar-pdf/area'
import { Thumbnail, useRenderDocs } from './PageGrid'

interface Props {
  file: InputFile
  /** Desde 1. */
  page: number
  cut: Cut
  onChange(cut: Cut): void
}

const corners: [Corner, string][] = [
  [['top', 'left'], 'Esquina de arriba a la izquierda'],
  [['top', 'right'], 'Esquina de arriba a la derecha'],
  [['bottom', 'left'], 'Esquina de abajo a la izquierda'],
  [['bottom', 'right'], 'Esquina de abajo a la derecha'],
]

const arrows: Record<string, Point> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }

/** Por debajo de esto, en píxeles, es una pulsación y no un arrastre. */
const slack = 4

const percent = (part: number) => `${part * 100}%`

/** Una página en la que se marca el área que se conserva: se dibuja, se mueve o se cambia desde las esquinas. */
export function CropArea({ file, page, cut, onChange }: Props) {
  const docs = useRenderDocs([file])
  const sheet = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; from: Point; start: Cut; change(to: Point): Cut; moving: boolean } | null>(null)
  const [width, height] = file.pageSizes![page - 1]!
  const place = { left: percent(cut.left), top: percent(cut.top), right: percent(cut.right), bottom: percent(cut.bottom) }

  const pointAt = (event: PointerEvent): Point => {
    const box = sheet.current!.getBoundingClientRect()
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]
  }

  const begin = (event: PointerEvent) => {
    if (event.button !== 0 || drag.current) return
    const from = pointAt(event)
    const target = event.target as HTMLElement
    const corner = corners[Number(target.dataset.corner)]?.[0]
    const onArea = target.classList.contains('crop-kept') && !isWhole(cut)
    const by = (to: Point) => [to[0] - from[0], to[1] - from[1]] as const
    const change = corner
      ? (to: Point) => resized(cut, corner, ...by(to))
      : onArea
        ? (to: Point) => moved(cut, ...by(to))
        : (to: Point) => drawn(from, to)
    drag.current = { id: event.pointerId, from, start: cut, change, moving: false }
    sheet.current!.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent) => {
    const now = drag.current
    if (now?.id !== event.pointerId) return
    const to = pointAt(event)
    const box = sheet.current!
    now.moving ||= Math.hypot((to[0] - now.from[0]) * box.clientWidth, (to[1] - now.from[1]) * box.clientHeight) >= slack
    if (now.moving) onChange(now.change(to))
  }
  const end = (event: PointerEvent) => {
    if (drag.current?.id !== event.pointerId) return
    if (event.type === 'pointercancel') onChange(drag.current.start)
    drag.current = null
  }

  const press = (event: KeyboardEvent, change: (x: number, y: number) => Cut) => {
    const step = arrows[event.key]
    if (!step || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    onChange(change(...step))
  }

  return (
    <div class="crop">
      <p id="crop-help">
        Arrastra sobre la página para marcar lo que quieres conservar.
        <span class="hidden-text"> Con el teclado, las flechas mueven el área o sus esquinas.</span>
      </p>
      <div
        class="crop-page"
        ref={sheet}
        // Cabe entera en la pantalla, a lo ancho y a lo alto.
        style={{ aspectRatio: `${width} / ${height}`, width: `min(100% - 64px, ${(65 * width) / height}dvh)` }}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <Thumbnail key={page} item={{ key: String(page), file, page, rotate: 0 }} docs={docs} />
        <span class="crop-shade">
          <span style={place} />
        </span>
        <button
          type="button"
          class="crop-kept"
          aria-label="Área que se conserva"
          aria-describedby="crop-help"
          data-whole={isWhole(cut) || undefined}
          style={place}
          onKeyDown={(event) => press(event, (x, y) => moved(cut, x, y))}
        />
        {corners.map(([corner, label], i) => (
          <button
            key={label}
            type="button"
            class={`corner ${corner.join(' ')}`}
            data-corner={i}
            aria-label={label}
            aria-describedby="crop-help"
            style={{
              left: percent(corner[1] === 'left' ? cut.left : 1 - cut.right),
              top: percent(corner[0] === 'top' ? cut.top : 1 - cut.bottom),
              cursor: (corner[0] === 'top') === (corner[1] === 'left') ? 'nwse-resize' : 'nesw-resize',
            }}
            onKeyDown={(event) => press(event, (x, y) => resized(cut, corner, x, y))}
          />
        ))}
      </div>
    </div>
  )
}
