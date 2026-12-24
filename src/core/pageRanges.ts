export type PageRange = [first: number, last: number]

/** Lee una lista como «1,5-8» y devuelve sus tramos tal como están escritos. Las páginas empiezan en 1. */
export function parseRanges(text: string, pageCount: number): { ranges: PageRange[] } | { error: string } {
  const ranges: PageRange[] = []
  for (const part of text.split(',')) {
    const match = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(part)
    if (!match) return { error: 'Escribe páginas como 1,5-8.' }
    const first = Number(match[1])
    const last = Number(match[2] ?? match[1])
    if (last < first) return { error: `El rango ${first}-${last} está al revés.` }
    const missing = [first, last].find((page) => page < 1 || page > pageCount)
    if (missing !== undefined) {
      return { error: `La página ${missing} no existe. El documento tiene ${pageCount}.` }
    }
    ranges.push([first, last])
  }
  return { ranges }
}

export function pagesIn([first, last]: PageRange): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

/** Como `parseRanges`, pero devuelve las páginas una a una, sin repetir y en el orden escrito. */
export function parsePages(text: string, pageCount: number): { pages: number[] } | { error: string } {
  const read = parseRanges(text, pageCount)
  return 'error' in read ? read : { pages: [...new Set(read.ranges.flatMap(pagesIn))] }
}

/** Escribe las páginas de forma que `parsePages` las lea en el mismo orden. */
export function formatPages(pages: number[]): string {
  const ranges: PageRange[] = []
  for (const page of pages) {
    const last = ranges.at(-1)
    if (last && page === last[1] + 1) last[1] = page
    else ranges.push([page, page])
  }
  return ranges.map(([first, last]) => (first === last ? `${first}` : `${first}-${last}`)).join(',')
}

export const allPages = (pageCount: number) => Array.from({ length: pageCount }, (_, i) => i + 1)
