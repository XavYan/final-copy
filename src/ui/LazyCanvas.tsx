import type { CSSProperties } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

interface Props {
  /** Dibuja en el lienzo. `side` es el lado mayor del hueco, en píxeles de la pantalla. */
  draw(canvas: HTMLCanvasElement, side: number, signal: AbortSignal): Promise<void>
  /** Se vuelve a dibujar cuando cambia algo de aquí. */
  source: unknown[]
  /** Estilo del lienzo. */
  style?: CSSProperties
  /** Estilo del hueco, que si no ocupa todo el elemento que lo contiene. */
  boxStyle?: CSSProperties
}

/** Solo tiene un lienzo mientras está cerca de la pantalla, para no agotar la memoria. */
export function LazyCanvas({ draw, source, style, boxStyle }: Props) {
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
    const { clientWidth, clientHeight } = box.current!
    draw(target, Math.max(clientWidth, clientHeight) * Math.min(devicePixelRatio, 2), controller.signal).then(
      () => void (target.dataset.drawn = ''),
      () => {
        if (!controller.signal.aborted) setFailed(true)
      },
    )
    return () => {
      controller.abort()
      // Safari en iPhone no libera la memoria del lienzo hasta que mide cero.
      target.width = target.height = 0
    }
  }, [near, ...source])

  return (
    <span class="lazy" ref={box} style={boxStyle}>
      {near && !failed && <canvas ref={canvas} style={style} />}
      {failed && 'Sin vista previa'}
    </span>
  )
}
