/** Lo que se quita por cada lado, de 0 a 1 de la página que se ve. */
export interface Cut {
  left: number
  top: number
  right: number
  bottom: number
}

export type Side = keyof Cut
export type Corner = readonly [vertical: 'top' | 'bottom', horizontal: 'left' | 'right']
/** De 0 a 1 de la página que se ve, desde arriba a la izquierda. */
export type Point = readonly [x: number, y: number]

export const noCut: Cut = { left: 0, top: 0, right: 0, bottom: 0 }

/** Lo menos que puede quedar a lo ancho y a lo alto. */
export const smallest = 0.05

const between = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

export const isWhole = (cut: Cut) => Object.values(cut).every((part) => part === 0)

/** Si se entiende lo que se quita y queda bastante página. El margen es por los decimales. */
export const isValidCut = ({ left, top, right, bottom }: Cut) =>
  [left, top, right, bottom].every((part) => part >= 0) && Math.max(left + right, top + bottom) <= 1 - smallest + 1e-9

/** El área entre dos puntos. Si es muy pequeña, crece hacia donde se arrastra. */
export function drawn(from: Point, to: Point): Cut {
  const [across, down] = [0, 1].map((axis) => {
    const [a, b] = [between(from[axis]!, 0, 1), between(to[axis]!, 0, 1)]
    const start = b < a ? Math.min(b, a - smallest) : a
    const first = between(start, 0, 1 - smallest)
    return [first, Math.max(first + smallest, a, b)] as const
  }) as [readonly [number, number], readonly [number, number]]
  return { left: across[0], right: 1 - across[1], top: down[0], bottom: 1 - down[1] }
}

/** La misma área en otro sitio, sin salirse de la página. */
export function moved(cut: Cut, x: number, y: number): Cut {
  const [dx, dy] = [between(x, -cut.left, cut.right), between(y, -cut.top, cut.bottom)]
  return { left: cut.left + dx, right: cut.right - dx, top: cut.top + dy, bottom: cut.bottom - dy }
}

/** El área con una esquina en otro sitio. */
export function resized(cut: Cut, [vertical, horizontal]: Corner, x: number, y: number): Cut {
  const grow = (part: number, opposite: number, by: number) => between(part + by, 0, Math.max(0, 1 - smallest - opposite))
  return {
    ...cut,
    ...(horizontal === 'left' ? { left: grow(cut.left, cut.right, x) } : { right: grow(cut.right, cut.left, -x) }),
    ...(vertical === 'top' ? { top: grow(cut.top, cut.bottom, y) } : { bottom: grow(cut.bottom, cut.top, -y) }),
  }
}
