import {
  PDFArray,
  PDFDict,
  type PDFDocument,
  PDFNull,
  PDFNumber,
  type PDFObject,
  type PDFPage,
  PDFRef,
  PDFStream,
} from '@cantoo/pdf-lib'
import { namedDestinations, resolveDestination } from './copy'
import { arrayAt, dictAt, isWidget, name, valuesOf } from './objects'
import { pruneOutline } from './outline'
import { trimResources } from './resources'

/**
 * Quita páginas (desde 0) y conserva lo demás: formularios, índice lateral,
 * propiedades. El documento queda listo para guardarlo.
 *
 * `removePage` de pdf-lib deja en el archivo el contenido de la página quitada,
 * de donde se podría recuperar, y se fía de los recuentos internos del PDF, que
 * a veces están mal. Aquí se rehace la lista de páginas y se borra lo que solo
 * usaban las quitadas, incluidas sus entradas en el índice lateral.
 */
export function removePages(doc: PDFDocument, indices: number[]): void {
  const pages = doc.getPages()
  const kept = pages.filter((_, i) => !indices.includes(i))
  const forgotten = new Set<PDFRef>(pages.map((page) => page.ref))
  for (const page of kept) forgotten.delete(page.ref)

  const named = namedDestinations(doc)
  const isGone = (dest: PDFObject | undefined) => {
    const target = resolveDestination(doc, dest, named)?.get(0)
    return target instanceof PDFRef && forgotten.has(target)
  }
  const opening = doc.catalog.lookup(name('OpenAction'))
  if (isGone(opening instanceof PDFDict ? opening.lookup(name('D')) : opening)) doc.catalog.delete(name('OpenAction'))
  for (const page of kept) removeLinks(page.node, isGone)
  pruneOutline(doc, isGone)
  forgetDestinations(doc, isGone)

  const annotationRefs = (page: PDFPage) => arrayAt(page.node, 'Annots')?.asArray() ?? []
  const stillShown = new Set(kept.flatMap(annotationRefs))
  for (const page of pages) {
    if (!forgotten.has(page.ref)) continue
    for (const ref of annotationRefs(page)) {
      if (ref instanceof PDFRef && !stillShown.has(ref) && isWidget(doc.context.lookup(ref))) forgotten.add(ref)
    }
  }
  const form = dictAt(doc.catalog, 'AcroForm')
  forgetFields(form, 'Fields', forgotten)
  // De los recursos comunes, un formulario solo necesita las letras. LibreOffice pone aquí los de todo el documento.
  const common = dictAt(form, 'DR')?.clone()
  if (common) {
    for (const key of ['XObject', 'Pattern', 'Shading', 'Properties']) common.delete(name(key))
    form!.set(name('DR'), common)
  }
  forgetTags(doc, forgotten)

  relabelPages(doc, pages.flatMap((page, i) => (forgotten.has(page.ref) || indices.includes(i) ? [] : [i])))
  const seen = new Set<PDFObject>()
  for (const { node } of kept) trimResources(node, seen)
  const root = doc.catalog.Pages()
  const inherited = ['Resources', 'MediaBox', 'CropBox', 'Rotate'].map(name)
  for (const { node } of kept) {
    for (const key of inherited) {
      const value = node.getInheritableAttribute(key)
      if (value) node.set(key, value)
    }
  }
  for (const { node } of kept) node.setParent(doc.catalog.get(name('Pages')) as PDFRef)
  for (const key of inherited) root.delete(key)
  root.set(name('Kids'), doc.context.obj(kept.map((page) => page.ref)))
  root.set(name('Count'), doc.context.obj(kept.length))

  for (const [, object] of doc.context.enumerateIndirectObjects()) forget(object, forgotten)
  forget(doc.catalog, forgotten)
  dropUnreachable(doc)
}

type IsGone = (dest: PDFObject | undefined) => boolean

function removeLinks(page: PDFDict, isGone: IsGone): void {
  const annotations = arrayAt(page, 'Annots')
  if (!annotations) return
  const rest = annotations.asArray().filter((_, i) => {
    const annotation = annotations.lookup(i)
    if (!(annotation instanceof PDFDict)) return true
    const action = dictAt(annotation, 'A')
    return !isGone(annotation.lookup(name('Dest')) ?? (action?.lookup(name('S')) === name('GoTo') ? action.lookup(name('D')) : undefined))
  })
  if (rest.length < annotations.size()) page.set(name('Annots'), page.context.obj(rest))
}

/** Los nombres de destino suelen repetir el título del apartado. */
function forgetDestinations(doc: PDFDocument, isGone: IsGone): void {
  const old = dictAt(doc.catalog, 'Dests')
  for (const key of old?.keys() ?? []) if (isGone(key)) old!.delete(key)
  const visited = new Set<PDFDict>()
  const visit = (tree: PDFDict | undefined) => {
    if (!tree || visited.has(tree)) return
    visited.add(tree)
    const names = arrayAt(tree, 'Names')
    if (names) {
      const rest: PDFObject[] = []
      for (let i = 0; i + 1 < names.size(); i += 2) if (!isGone(names.lookup(i))) rest.push(names.get(i), names.get(i + 1))
      tree.set(name('Names'), doc.context.obj(rest))
    }
    const kids = arrayAt(tree, 'Kids')
    kids?.asArray().forEach((_, i) => {
      const kid = kids.lookup(i)
      if (kid instanceof PDFDict) visit(kid)
    })
  }
  visit(dictAt(dictAt(doc.catalog, 'Names'), 'Dests'))
}

/** Rehace la numeración propia del documento («i, ii, 1, 2»), para que cada página conserve la suya. */
function relabelPages(doc: PDFDocument, kept: number[]): void {
  const ranges: { start: number; label: PDFDict }[] = []
  const visit = (tree: PDFDict | undefined, depth = 0) => {
    const nums = arrayAt(tree, 'Nums')
    for (let i = 0; nums && i + 1 < nums.size(); i += 2) {
      const [start, label] = [nums.lookup(i), nums.lookup(i + 1)]
      if (start instanceof PDFNumber && label instanceof PDFDict) ranges.push({ start: start.asNumber(), label })
    }
    const kids = arrayAt(tree, 'Kids')
    kids?.asArray().forEach((_, i) => {
      const kid = kids.lookup(i)
      if (kid instanceof PDFDict && depth < 32) visit(kid, depth + 1)
    })
  }
  visit(dictAt(doc.catalog, 'PageLabels'))
  if (ranges.length === 0) return
  const nums = kept.flatMap((page, i) => {
    const range = ranges.findLast(({ start }) => start <= page)
    const label = range ? range.label.clone() : doc.context.obj({})
    const first = label.lookup(name('St'))
    label.set(name('St'), PDFNumber.of((first instanceof PDFNumber ? first.asNumber() : 1) + page - (range?.start ?? 0)))
    return [PDFNumber.of(i), label]
  })
  doc.catalog.set(name('PageLabels'), doc.context.obj({ Nums: nums }))
}

/** Quita los campos que solo estaban en páginas quitadas, con lo que tuvieran escrito. */
function forgetFields(dict: PDFDict | undefined, key: 'Fields' | 'Kids', forgotten: Set<PDFRef>, depth = 0): void {
  const list = arrayAt(dict, key)
  if (!dict || !list || depth > 32) return
  const rest = list.asArray().filter((ref, i) => {
    if (!(ref instanceof PDFRef)) return true
    if (forgotten.has(ref)) return false
    const field = list.lookup(i)
    if (!(field instanceof PDFDict) || !arrayAt(field, 'Kids')?.size()) return true
    forgetFields(field, 'Kids', forgotten, depth + 1)
    const empty = arrayAt(field, 'Kids')!.size() === 0
    if (empty) forgotten.add(ref)
    return !empty
  })
  dict.set(name(key), dict.context.obj(rest))
}

/** Las etiquetas de accesibilidad pueden repetir el texto de la página. */
function forgetTags(doc: PDFDocument, forgotten: Set<PDFRef>): void {
  const visited = new Set<PDFObject>()
  /** Devuelve si la etiqueta conserva algo de una página que se queda. */
  const visit = (item: PDFObject | undefined, inForgotten: boolean): boolean => {
    const object = item instanceof PDFRef ? doc.context.lookup(item) : item
    if (object instanceof PDFArray) {
      const keeps = object.asArray().map((child) => visit(child, inForgotten))
      for (let i = keeps.length - 1; i >= 0; i--) if (!keeps[i]) object.remove(i)
      return keeps.some(Boolean)
    }
    if (!(object instanceof PDFDict)) return object !== undefined && !inForgotten
    if (visited.has(object)) return true
    visited.add(object)
    const page = object.get(name('Pg'))
    const here = page instanceof PDFRef ? forgotten.has(page) : inForgotten
    const children = object.get(name('K'))
    const keeps = children ? visit(children, here) : !here
    if (!keeps && item instanceof PDFRef) forgotten.add(item)
    return keeps
  }
  const root = dictAt(doc.catalog, 'StructTreeRoot')
  visit(root?.get(name('K')), false)
}

/** Quita las menciones a lo olvidado. En las listas deja un hueco, porque el orden puede importar. */
function forget(object: PDFObject, forgotten: Set<PDFRef>): void {
  const isForgotten = (value: PDFObject) => value instanceof PDFRef && forgotten.has(value)
  const dict = object instanceof PDFStream ? object.dict : object
  if (dict instanceof PDFDict) {
    for (const [key, value] of dict.entries()) {
      if (isForgotten(value)) dict.delete(key)
      else forget(value, forgotten)
    }
  } else if (dict instanceof PDFArray) {
    dict.asArray().forEach((value, i) => {
      if (isForgotten(value)) dict.set(i, PDFNull)
      else forget(value, forgotten)
    })
  }
}

/** Borra los objetos a los que ya no se llega desde el documento. */
function dropUnreachable({ context }: PDFDocument): void {
  const { Root, Info, ID } = context.trailerInfo
  const reached = new Set<PDFRef>()
  const pending = [Root, Info, ID].filter((object) => object !== undefined)
  while (pending.length > 0) {
    const object = pending.pop()!
    if (object instanceof PDFRef) {
      if (reached.has(object)) continue
      reached.add(object)
      const target = context.lookup(object)
      if (target) pending.push(target)
    } else {
      for (const value of valuesOf(object)) pending.push(value)
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!reached.has(ref)) context.delete(ref)
  }
}
