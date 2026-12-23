export type TurnFilter = 'todas' | 'verticales' | 'horizontales'

/** Indica qué páginas entran en el filtro, según su ancho y alto. Las cuadradas solo entran en «todas». */
export function matches([width, height]: [number, number], filter: TurnFilter): boolean {
  if (filter === 'todas') return true
  return filter === 'verticales' ? height > width : width > height
}

/** Las medidas de una página después de girarla. */
export function turned([width, height]: [number, number], turn: number): [number, number] {
  return turn % 180 === 0 ? [width, height] : [height, width]
}

/** Suma un cuarto de vuelta a las páginas del filtro. `sizes` son las medidas tal como se ven. */
export function applyTurn(turns: number[], sizes: [number, number][], delta: 90 | -90, filter: TurnFilter): number[] {
  return turns.map((turn, i) => (matches(sizes[i]!, filter) ? (turn + delta + 360) % 360 : turn))
}
