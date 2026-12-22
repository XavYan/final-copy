/** Lee una lista como «1,5-8». Las páginas empiezan en 1, no se repiten y conservan el orden escrito. */
export function parsePages(text: string, pageCount: number): { pages: number[] } | { error: string } {
  const pages = new Set<number>()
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
    for (let page = first; page <= last; page++) pages.add(page)
  }
  return { pages: [...pages] }
}

/** Escribe las páginas de forma que `parsePages` las lea en el mismo orden. */
export function formatPages(pages: number[]): string {
  const ranges: [number, number][] = []
  for (const page of pages) {
    const last = ranges.at(-1)
    if (last && page === last[1] + 1) last[1] = page
    else ranges.push([page, page])
  }
  return ranges.map(([first, last]) => (first === last ? `${first}` : `${first}-${last}`)).join(',')
}
