import { PDFDict, type PDFDocument, PDFNumber, type PDFObject, PDFRef } from '@cantoo/pdf-lib'
import { dictAt, name } from './objects'

/** Quita del índice lateral las entradas que llevan a páginas quitadas y no tienen dentro otras que sigan. */
export function pruneOutline(doc: PDFDocument, isGone: (dest: PDFObject | undefined) => boolean): void {
  const visited = new Set<PDFDict>()

  /** Rehace los hijos de una entrada y devuelve cuántas se ven debajo de ella. */
  const rebuild = (parent: PDFDict): number => {
    const kept: { ref: PDFRef; dict: PDFDict; below: number }[] = []
    let ref = parent.get(name('First'))
    while (ref instanceof PDFRef) {
      const dict = doc.context.lookup(ref)
      if (!(dict instanceof PDFDict) || visited.has(dict)) break
      visited.add(dict)
      const next = dict.get(name('Next'))
      const below = rebuild(dict)
      const action = dictAt(dict, 'A')
      const gone = isGone(dict.lookup(name('Dest')) ?? (action?.lookup(name('S')) === name('GoTo') ? action.lookup(name('D')) : undefined))
      if (gone) for (const key of ['Dest', 'A', 'SE']) dict.delete(name(key))
      if (!gone || dict.has(name('First'))) kept.push({ ref, dict, below })
      ref = next
    }
    if (kept.length === 0) {
      for (const key of ['First', 'Last', 'Count']) parent.delete(name(key))
      return 0
    }
    kept.forEach(({ dict }, i) => {
      for (const [key, neighbour] of [['Prev', kept[i - 1]], ['Next', kept[i + 1]]] as const) {
        if (neighbour) dict.set(name(key), neighbour.ref)
        else dict.delete(name(key))
      }
    })
    parent.set(name('First'), kept[0]!.ref)
    parent.set(name('Last'), kept.at(-1)!.ref)
    const count = parent.lookup(name('Count'))
    const visible = kept.reduce((sum, { below }) => sum + 1 + below, 0)
    // Un recuento negativo significa que la entrada está plegada.
    const folded = count instanceof PDFNumber && count.asNumber() < 0
    parent.set(name('Count'), PDFNumber.of(folded ? -visible : visible))
    return folded ? 0 : visible
  }

  const root = dictAt(doc.catalog, 'Outlines')
  if (!root) return
  rebuild(root)
  if (!root.has(name('First'))) doc.catalog.delete(name('Outlines'))
}
