import { PDFArray, PDFDict, PDFDocument, PDFName, type PDFObject, PDFPageLeaf, PDFString } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { makePdf } from '../../tests/fixtures/make'
import { difference, pixelsOf, textOf } from '../../tests/fixtures/read'
import { appendPages, hasAttachments, hasOutline } from './copy'

const name = PDFName.of

/** Tres páginas; la primera lleva los enlaces indicados. */
async function withLinks(links: (doc: PDFDocument) => Record<string, any>[]): Promise<PDFDocument> {
  const doc = await PDFDocument.load(await makePdf({ pages: 3 }))
  const [page] = doc.getPages()
  const annotations = links(doc).map((link) =>
    doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], P: page!.ref, ...link })),
  )
  page!.node.set(name('Annots'), doc.context.obj(annotations))
  return PDFDocument.load(await doc.save())
}

/** A qué página, desde 1, lleva cada enlace de la primera página. Falla si queda alguna página suelta. */
async function targets(doc: PDFDocument): Promise<(number | null)[]> {
  const saved = await PDFDocument.load(await doc.save())
  const pages = saved.getPages()
  const leaves = saved.context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFPageLeaf)
  expect(leaves).toHaveLength(pages.length)
  const annotations = pages[0]!.node.lookupMaybe(name('Annots'), PDFArray)
  return (annotations?.asArray() ?? []).map((_, i) => {
    const link = annotations!.lookup(i, PDFDict)
    const dest = link.lookup(name('Dest')) ?? link.lookupMaybe(name('A'), PDFDict)?.lookup(name('D'))
    if (!(dest instanceof PDFArray)) return null
    return pages.findIndex((page) => page.ref === dest.get(0)) + 1
  })
}

async function copy(source: PDFDocument, ...parts: (number[] | undefined)[]): Promise<PDFDocument> {
  const target = await PDFDocument.create()
  for (const part of parts) await appendPages(target, source, part)
  return target
}

const pageRef = (doc: PDFDocument, i: number): PDFObject => doc.getPage(i).ref
const everyKind = (doc: PDFDocument) => {
  const fit = (i: number) => doc.context.obj([pageRef(doc, i), 'Fit'])
  doc.catalog.set(name('Dests'), doc.context.obj({ viejo: { D: fit(1) } }))
  const leaf = doc.context.register(doc.context.obj({ Names: [PDFString.of('nuevo'), fit(2)] }))
  doc.catalog.set(name('Names'), doc.context.obj({ Dests: { Kids: [leaf] } }))
  return [
    { Dest: fit(2) },
    { A: { S: 'GoTo', D: fit(1) } },
    { Dest: name('viejo') },
    { A: { S: 'GoTo', D: PDFString.of('nuevo') } },
  ]
}

test('los enlaces llevan a la página copiada, también con destinos con nombre', async () => {
  expect(await targets(await copy(await withLinks(everyKind), undefined))).toEqual([3, 2, 2, 3])
})

test('los enlaces siguen a las páginas cuando cambian de orden', async () => {
  expect(await targets(await copy(await withLinks(everyKind), [0, 2, 1]))).toEqual([2, 3, 3, 2])
})

test('se quitan los enlaces a páginas que no se copian, y no queda rastro de ellas', async () => {
  const doc = await copy(await withLinks(everyKind), [0, 1])
  expect(await targets(doc)).toEqual([2, 2])
  expect(await textOf(await doc.save())).toEqual(['Página 1', 'Página 2'])
})

test('tampoco queda rastro por otras vías: artículos, acciones de página y acciones encadenadas', async () => {
  const source = await withLinks((doc) => {
    const go = () => ({ S: 'GoTo', D: [pageRef(doc, 2), 'Fit'] })
    const { node } = doc.getPage(0)
    node.set(name('B'), doc.context.obj([doc.context.register(doc.context.obj({ P: pageRef(doc, 2) }))]))
    node.set(name('AA'), doc.context.obj({ O: go() }))
    return [{ AA: { E: go() }, A: { S: 'URI', URI: PDFString.of('https://example.com'), Next: go() } }]
  })
  expect(await targets(await copy(source, [0]))).toEqual([null])
})

test('el mismo documento se puede copiar varias veces', async () => {
  const source = await withLinks(everyKind)
  expect(await targets(await copy(source, [0]))).toEqual([])
  expect(await targets(await copy(source, undefined))).toEqual([3, 2, 2, 3])
  expect(await textOf(await (await copy(source, [2, 0, 0], [1])).save())).toEqual(['Página 3', 'Página 1', 'Página 1', 'Página 2'])
})

test('conserva los enlaces a la web y quita las acciones que no se pueden copiar', async () => {
  const uri = { S: 'URI', URI: PDFString.of('https://example.com') }
  const doc = await copy(await withLinks((d) => [{ A: uri }, { A: { S: 'Hide', T: pageRef(d, 2) } }, { Dest: PDFString.of('no existe') }]), [0])
  expect(await targets(doc)).toEqual([null, null, null])
  const links = doc.getPage(0).node.lookup(name('Annots'), PDFArray)
  expect([0, 1, 2].map((i) => links.lookup(i, PDFDict).has(name('A')))).toEqual([true, false, false])
})

test.each([{ OFF: true }, { BaseState: true }])('las capas ocultas siguen ocultas: %o', async (kind) => {
  const doc = await PDFDocument.load(await makePdf({ pages: 1 }))
  const layer = doc.context.register(doc.context.obj({ Type: 'OCG', Name: PDFString.of('Oculta') }))
  doc.catalog.set(name('OCProperties'), doc.context.obj({ OCGs: [layer], D: kind.OFF ? { OFF: [layer] } : { BaseState: 'OFF' } }))
  const { node } = doc.getPage(0)
  node.set(name('Resources'), doc.context.obj({ Properties: { Capa: layer } }))
  node.set(name('Contents'), doc.context.register(doc.context.stream('/OC /Capa BDC 1 0 0 rg 0 0 200 200 re f EMC')))
  const source = await PDFDocument.load(await doc.save())
  const target = await PDFDocument.load(await makePdf({ pages: 1 }))
  await appendPages(target, source)
  await appendPages(target, await PDFDocument.load(await doc.save()))
  const blank = await PDFDocument.create()
  blank.addPage([300, 400])
  const saved = await target.save()
  for (const n of [2, 3]) expect(difference(await pixelsOf(saved, n), await pixelsOf(await blank.save()))).toBe(0)
})

test('sabe si un documento lleva archivos adjuntos', async () => {
  const load = async () => PDFDocument.load(await makePdf({ pages: 1 }))
  const doc = await load()
  expect(hasAttachments(doc)).toBe(false)
  doc.catalog.set(name('Names'), doc.context.obj({ EmbeddedFiles: { Names: [] } }))
  expect(hasAttachments(doc)).toBe(false)
  doc.catalog.set(name('Names'), doc.context.obj({ EmbeddedFiles: { Kids: [{}] } }))
  expect(hasAttachments(doc)).toBe(true)
  const linked = await load()
  linked.catalog.set(name('AF'), linked.context.obj([{ Type: 'Filespec' }]))
  expect(hasAttachments(linked)).toBe(true)
})

test('sabe si un documento tiene índice lateral', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 1 }))
  expect(hasOutline(doc)).toBe(false)
  doc.catalog.set(name('Outlines'), doc.context.obj({ First: { Title: PDFString.of('Uno') } }))
  expect(hasOutline(doc)).toBe(true)
})
