import {
  PDFArray,
  PDFDict,
  type PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObjectCopier,
  PDFPage,
  PDFRef,
  PDFString,
  type PDFObject,
} from '@cantoo/pdf-lib'
import { annotationsOf, arrayAt, dictAt, name } from './objects'
import { trimResources } from './resources'

/**
 * Añade páginas de un documento al final de otro, y devuelve las nuevas.
 *
 * `copyPages` de pdf-lib arrastra enteras las páginas a las que apunta un enlace,
 * aunque no se hayan pedido, y el enlace deja de funcionar. Aquí los enlaces se
 * dirigen a las páginas nuevas, y los que apuntan a una página que no se copia
 * se quitan. Tampoco se arrastran las imágenes de las páginas que no se copian, y se
 * conserva qué capas estaban ocultas.
 */
export async function appendPages(
  target: PDFDocument,
  source: PDFDocument,
  indices: number[] = source.getPageIndices(),
): Promise<PDFPage[]> {
  await source.flush()
  if (!detached.has(source)) detachPages(source)
  detached.add(source)
  const seen = new Set<PDFObject>()
  for (const index of new Set(indices)) trimResources(source.getPage(index).node, seen)
  const copier = PDFObjectCopier.for(source.context, target.context)
  const pages = indices.map((index) => {
    const node = copier.copy(source.getPage(index).node)
    return target.addPage(PDFPage.of(node, target.context.register(node), target))
  })
  const refs = new Map<number, PDFRef>()
  indices.forEach((index, i) => {
    if (!refs.has(index)) refs.set(index, pages[i]!.ref)
  })
  for (const page of pages) attachLinks(page, refs)
  copyLayers(target, source, copier)
  return pages
}

/** El índice lateral, que `appendPages` no copia. */
export function hasOutline(doc: PDFDocument): boolean {
  return dictAt(dictAt(doc.catalog, 'Outlines'), 'First') !== undefined
}

/** Archivos guardados dentro del PDF, como los datos de una factura electrónica. */
export function hasAttachments(doc: PDFDocument): boolean {
  if ((arrayAt(doc.catalog, 'AF')?.size() ?? 0) > 0) return true
  const tree = dictAt(dictAt(doc.catalog, 'Names'), 'EmbeddedFiles')
  return ['Names', 'Kids'].some((key) => (arrayAt(tree, key)?.size() ?? 0) > 0)
}

/** Acciones que no llevan dentro referencias a otras páginas del documento. */
const safeActions = ['GoTo', 'GoToR', 'URI', 'Launch', 'Named'].map(name)

/** Documentos ya preparados, porque de uno se pueden copiar páginas muchas veces. */
const detached = new WeakSet<PDFDocument>()

/** Deja cada enlace con el número de su página en lugar de una referencia. */
function detachPages(doc: PDFDocument): void {
  const pageNumbers = new Map(doc.getPages().map((page, i) => [page.ref, i]))
  const named = namedDestinations(doc)
  const detach = (dest: PDFObject | undefined): PDFArray | undefined => {
    const found = resolveDestination(doc, dest, named)
    const first = found?.get(0)
    const page = first instanceof PDFRef ? pageNumbers.get(first) : first instanceof PDFNumber && first.asNumber()
    if (!found || typeof page !== 'number') return undefined
    return doc.context.obj([page, ...found.asArray().slice(1)])
  }
  for (const { node } of doc.getPages()) {
    node.delete(name('B'))
    node.delete(name('AA'))
    for (const annotation of annotationsOf(node)) {
      annotation.delete(name('P'))
      annotation.delete(name('AA'))
      if (annotation.has(name('Dest'))) setOrDelete(annotation, 'Dest', detach(annotation.lookup(name('Dest'))))
      const action = dictAt(annotation, 'A')
      if (!action) continue
      action.delete(name('Next'))
      action.delete(name('SD'))
      const type = action.lookup(name('S'))
      if (type === name('GoTo')) setOrDelete(action, 'D', detach(action.lookup(name('D'))))
      const broken = type === name('GoTo') && !action.has(name('D'))
      if (broken || !safeActions.some((safe) => safe === type)) annotation.delete(name('A'))
    }
  }
}

function setOrDelete(dict: PDFDict, key: string, value: PDFObject | undefined): void {
  if (value) dict.set(name(key), value)
  else dict.delete(name(key))
}

function attachLinks(page: PDFPage, refs: Map<number, PDFRef>): void {
  const annotations = arrayAt(page.node, 'Annots')
  if (!annotations) return
  for (let i = annotations.size() - 1; i >= 0; i--) {
    const annotation = annotations.lookup(i)
    if (!(annotation instanceof PDFDict)) continue
    const action = dictAt(annotation, 'A')
    const dest = arrayAt(annotation, 'Dest') ?? (action?.lookup(name('S')) === name('GoTo') && arrayAt(action, 'D'))
    const number = dest && dest.get(0)
    if (!dest || !(number instanceof PDFNumber)) continue
    const ref = refs.get(number.asNumber())
    if (ref) dest.set(0, ref)
    else annotations.remove(i)
  }
}

/** La lista `[página, vista…]` a la que lleva un enlace, también si usa un nombre. */
export function resolveDestination(
  doc: PDFDocument,
  dest: PDFObject | undefined,
  named: Map<string, PDFObject | undefined>,
): PDFArray | undefined {
  let found = dest
  if (dest instanceof PDFName) found = dictAt(doc.catalog, 'Dests')?.lookup(dest)
  else if (dest instanceof PDFString || dest instanceof PDFHexString) found = named.get(dest.decodeText())
  if (found instanceof PDFDict) found = found.lookup(name('D'))
  return found instanceof PDFArray ? found : undefined
}

/** Los destinos con nombre que figuran en el índice de nombres del documento. */
export function namedDestinations(doc: PDFDocument): Map<string, PDFObject | undefined> {
  return new Map(destinationPairs(doc).map(([key, dest]) => [key.decodeText(), doc.context.lookup(dest)]))
}

/** Los destinos con nombre del documento, tal como están escritos y en su orden. */
export function destinationPairs(doc: PDFDocument): [PDFString | PDFHexString, PDFObject][] {
  const found: [PDFString | PDFHexString, PDFObject][] = []
  const visited = new Set<PDFDict>()
  const visit = (tree: PDFDict | undefined) => {
    if (!tree || visited.has(tree)) return
    visited.add(tree)
    const names = arrayAt(tree, 'Names')
    for (let i = 0; names && i + 1 < names.size(); i += 2) {
      const key = names.lookup(i)
      if (key instanceof PDFString || key instanceof PDFHexString) found.push([key, names.get(i + 1)])
    }
    const kids = arrayAt(tree, 'Kids')
    for (let i = 0; kids && i < kids.size(); i++) {
      const kid = kids.lookup(i)
      if (kid instanceof PDFDict) visit(kid)
    }
  }
  visit(dictAt(dictAt(doc.catalog, 'Names'), 'Dests'))
  return found
}

/** Sin esto, las capas ocultas del original se verían en la copia. */
function copyLayers(target: PDFDocument, source: PDFDocument, copier: PDFObjectCopier): void {
  const original = dictAt(source.catalog, 'OCProperties')
  if (!original) return
  const key = name('OCProperties')
  if (!dictAt(target.catalog, 'OCProperties')) {
    target.catalog.set(key, target.context.obj({ OCGs: [], D: { ON: [], OFF: [], Order: [] } }))
  }
  const layers = dictAt(target.catalog, 'OCProperties')!
  const append = (list: PDFArray | undefined, refs: PDFObject[]) => {
    for (const ref of refs) list?.push(copier.copy(ref))
  }
  const all = arrayAt(original, 'OCGs')?.asArray() ?? []
  const config = dictAt(original, 'D')
  const on = arrayAt(config, 'ON')?.asArray() ?? []
  const hidden = config?.lookup(name('BaseState')) === name('OFF') ? all.filter((ref) => !on.includes(ref)) : []
  append(arrayAt(layers, 'OCGs'), all)
  append(arrayAt(dictAt(layers, 'D'), 'Order'), all)
  append(arrayAt(dictAt(layers, 'D'), 'OFF'), [...hidden, ...(arrayAt(config, 'OFF')?.asArray() ?? [])])
}
