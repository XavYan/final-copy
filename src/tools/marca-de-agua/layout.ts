import type { Letter } from '../../core/letters'
import type { InputFile } from '../../core/types'

export interface WatermarkOptions {
  kind: 'texto' | 'imagen'
  text: string
  letter: Letter
  size: number
  color: string
  image: InputFile | null
  /** Ancho de la imagen, en tanto por ciento del de la página. */
  width: number
  position: `${'arriba' | 'centro' | 'abajo'}-${'izquierda' | 'centro' | 'derecha'}`
  /** Repetida por toda la página, sin contar la posición. */
  mosaic: boolean
  opacity: 1 | 0.75 | 0.5 | 0.25
  /** Grados, en contra de las agujas del reloj. */
  turn: 0 | 45 | 90 | 180 | 270
  pages: number[]
  /** Por qué no se entiende lo escrito en la caja de las páginas. */
  pagesError?: string
  layer: 'encima' | 'debajo'
}

type Size = [width: number, height: number]

/** Lo que separa la marca de los bordes, y una copia de otra, en puntos. */
const margin = 28
const gap = 60

/** Las mayúsculas ocupan el 72 % del tamaño de la letra. El renglón baja la mitad para que queden centradas. */
export const baseline = -0.36

/** Centros de cada copia en la página que se ve, con el origen abajo a la izquierda. */
export function placeMarks(
  [width, height]: Size,
  mark: Size,
  { position, mosaic, turn }: Pick<WatermarkOptions, 'position' | 'mosaic' | 'turn'>,
): [x: number, y: number][] {
  const angle = (turn * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))]
  // Lo que ocupa la marca ya girada.
  const box: Size = [mark[0] * cos + mark[1] * sin, mark[0] * sin + mark[1] * cos]
  if (mosaic) {
    const [xs, ys] = [repeat(width, box[0] + gap), repeat(height, box[1] + gap)]
    return ys.flatMap((y) => xs.map((x): [number, number] => [x, y]))
  }
  const [edge, side] = position.split('-')
  const x = side === 'centro' ? width / 2 : side === 'izquierda' ? margin + box[0] / 2 : width - margin - box[0] / 2
  const y = edge === 'centro' ? height / 2 : edge === 'abajo' ? margin + box[1] / 2 : height - margin - box[1] / 2
  return [[x, y]]
}

/** Puntos separados `step`, a partir del centro, que llegan a los dos extremos. */
function repeat(length: number, step: number): number[] {
  const around = Math.max(0, Math.ceil(length / 2 / step - 0.5))
  return Array.from({ length: around * 2 + 1 }, (_, i) => length / 2 + (i - around) * step)
}

/** Lo que mide la marca sin girar. `textWidth` es lo que ocupa el texto a lo ancho. */
export function markSize({ kind, size, width, image }: WatermarkOptions, pageWidth: number, textWidth: number): Size {
  if (kind === 'texto') return [textWidth, size]
  const [w, h] = image!.imageSize!
  const wide = (pageWidth * width) / 100
  return [wide, (wide * h) / w]
}
