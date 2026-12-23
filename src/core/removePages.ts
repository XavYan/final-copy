import { PDFArray, PDFDict, type PDFDocument, PDFNull, type PDFObject, PDFRef, PDFStream } from '@cantoo/pdf-lib'
import { namedDestinations, resolveDestination } from './copy'
import { annotationsOf, arrayAt, dictAt, isWidget, name, valuesOf } from './objects'

/**
 * Quita páginas (desde 0) y conserva lo demás: formularios, índice lateral,
 * propiedades. El documento queda listo para guardarlo.
 *
 * `removePage` de pdf-lib deja en el archivo el contenido de la página quitada,
 * de donde se podría recuperar, y se fía de los recuentos internos del PDF, que
 * a veces están mal. Aquí se rehace la lista de páginas y se borra lo que solo
 * usaban las quitadas.
 */
export function removePages(doc: PDFDocument, indices: number[]): void {
  const pages = doc.getPages()
  const kept = pages.filter((_, i) => !indices.includes(i))
  const forgotten = new Set<PDFRef>(pages.map((page) => page.ref))
  for (const page of kept) forgotten.delete(page.ref)

  for (const page of kept) removeLinks(doc, page.node, forgotten)
  for (const page of pages) {
    if (!forgotten.has(page.ref)) continue
    for (const ref of arrayAt(page.node, 'Annots')?.asArray() ?? []) {
      if (ref instanceof PDFRef && isWidget(doc.context.lookup(ref))) forgotten.add(ref)
    }
  }
  forgetFields(dictAt(doc.catalog, 'AcroForm'), 'Fields', forgotten)
  forgetTags(doc, forgotten)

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
  // La numeración propia del documento va por posición y ya no coincidiría.
  doc.catalog.delete(name('PageLabels'))

  for (const [, object] of doc.context.enumerateIndirectObjects()) forget(object, forgotten)
  forget(doc.catalog, forgotten)
  dropUnreachable(doc)
}

function removeLinks(doc: PDFDocument, page: PDFDict, forgotten: Set<PDFRef>): void {
  const annotations = arrayAt(page, 'Annots')
  if (!annotations) return
  const named = namedDestinations(doc)
  const broken = annotationsOf(page).filter((annotation) => {
    const action = dictAt(annotation, 'A')
    const dest = annotation.lookup(name('Dest')) ?? (action?.lookup(name('S')) === name('GoTo') ? action.lookup(name('D')) : undefined)
    const target = resolveDestination(doc, dest, named)?.get(0)
    return target instanceof PDFRef && forgotten.has(target)
  })
  if (broken.length === 0) return
  const rest = annotations.asArray().filter((_, i) => !broken.some((annotation) => annotation === annotations.lookup(i)))
  page.set(name('Annots'), doc.context.obj(rest))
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
    if (object instanceof PDFArray) return object.asArray().map((child) => visit(child, inForgotten)).some(Boolean)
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
