import { type PageRange, pagesIn } from '../../core/pageRanges'

export type SplitOptions =
  | { mode: 'rangos'; ranges: PageRange[]; merge: boolean }
  | { mode: 'cada'; every: number }
  | { mode: 'paginas'; pages: number[]; merge: boolean }
  | { mode: 'tamano'; maxBytes: number }

/** Las páginas (desde 1) de cada PDF que saldrá. Por tamaño no se sabe hasta hacerlo. */
export function planSplit(o: Exclude<SplitOptions, { mode: 'tamano' }>, pageCount: number): number[][] {
  if (o.mode === 'cada') {
    if (o.every < 1) return []
    return Array.from({ length: Math.ceil(pageCount / o.every) }, (_, i) =>
      pagesIn([i * o.every + 1, Math.min((i + 1) * o.every, pageCount)]),
    )
  }
  const groups = o.mode === 'rangos' ? o.ranges.map(pagesIn) : o.pages.map((page) => [page])
  return o.merge && groups.length > 0 ? [groups.flat()] : groups
}
