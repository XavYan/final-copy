import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFPageTree, PDFRef, PDFString } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { file, makePdf } from '../../tests/fixtures/make'
import { textOf } from '../../tests/fixtures/read'
import { openPdf, savePdf } from './pdf'
import { removePages } from './removePages'
import { lossWarnings } from './warnings'

const name = PDFName.of

/** Quita páginas y devuelve el documento guardado y vuelto a abrir. */
async function remove(source: PDFDocument, indices: number[]) {
  const doc = await openPdf(file(await source.save({ updateFieldAppearances: false })))
  removePages(doc, indices)
  const bytes = await savePdf(doc)
  return { bytes, doc: await PDFDocument.load(bytes, { updateMetadata: false }) }
}

/** Todo lo que hay escrito en el archivo, también lo que ninguna página usa. */
async function everything(bytes: Uint8Array): Promise<string> {
  const { context } = await PDFDocument.load(bytes, { updateMetadata: false })
  return context.enumerateIndirectObjects().map(([, object]) => object.toString()).join('\n')
}

const pages = async (count: number) => PDFDocument.load(await makePdf({ pages: count }))

test('de la página quitada no queda nada en el archivo', async () => {
  const source = await PDFDocument.create()
  for (const secret of ['publico', 'SECRETO']) {
    const page = source.addPage()
    page.node.set(name('Contents'), source.context.register(source.context.stream(`BT (${secret}) Tj ET`)))
    page.node.set(name('Marca'), source.context.register(PDFString.of(secret)))
  }
  const before = await source.save()
  expect(await everything(before)).toContain('SECRETO')
  const { bytes } = await remove(source, [1])
  expect(await everything(bytes)).toContain('publico')
  expect(await everything(bytes)).not.toContain('SECRETO')
  expect(bytes.length).toBeLessThan(before.length)
})

test('conserva los campos de las otras páginas y borra los de las quitadas', async () => {
  const source = await pages(2)
  const form = source.getForm()
  for (const [i, value] of ['se queda', 'SE VA'].entries()) {
    const field = form.createTextField(`grupo.campo${i}`)
    field.setText(value)
    field.addToPage(source.getPage(i), { x: 10, y: 10 })
  }
  const both = form.createTextField('ambas')
  both.setText('en las dos')
  both.addToPage(source.getPage(0), { x: 10, y: 80 })
  both.addToPage(source.getPage(1), { x: 10, y: 80 })
  await source.save()
  const { bytes, doc } = await remove(source, [1])
  const fields = doc.getForm().getFields()
  expect(fields.map((field) => field.getName())).toEqual(['grupo.campo0', 'ambas'])
  expect(doc.getForm().getTextField('grupo.campo0').getText()).toBe('se queda')
  expect(doc.getForm().getTextField('ambas').acroField.getWidgets()).toHaveLength(1)
  expect(await everything(bytes)).not.toMatch(/campo1|SE VA/)
})

test('quita los enlaces a páginas eliminadas y conserva los demás', async () => {
  const source = await pages(3)
  const { context } = source
  const link = (more: Record<string, any>) => context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], ...more }))
  const to = (i: number) => [source.getPage(i).ref, 'Fit']
  source.catalog.set(name('Dests'), context.obj({ fin: to(2) }))
  source.getPage(0).node.set(name('Annots'), context.obj([
    link({ Dest: to(1) }), link({ Dest: to(2) }), link({ A: { S: 'GoTo', D: to(2) } }), link({ Dest: name('fin') }),
    link({ A: { S: 'URI', URI: PDFString.of('https://example.com') } }),
  ]))
  const { doc } = await remove(source, [2])
  const links = doc.getPage(0).node.lookup(name('Annots'), PDFArray)
  expect(links.size()).toBe(2)
  expect(links.lookup(0, PDFDict).lookup(name('Dest'), PDFArray).get(0)).toBe(doc.getPage(1).ref)
  expect(links.lookup(1, PDFDict).has(name('A'))).toBe(true)
})

test('conserva el índice lateral y las propiedades, sin referencias rotas', async () => {
  const source = await pages(2)
  source.setTitle('Memoria anual')
  const { context } = source
  const item = (title: string, i: number) => context.register(context.obj({ Title: PDFString.of(title), Dest: [source.getPage(i).ref, 'Fit'] }))
  const [one, two] = [item('Uno', 0), item('Dos', 1)]
  context.lookup(one, PDFDict).set(name('Next'), two)
  source.catalog.set(name('Outlines'), context.obj({ First: one, Last: two, Count: 2 }))
  const { doc } = await remove(source, [1])
  expect(doc.getTitle()).toBe('Memoria anual')
  const first = doc.catalog.lookup(name('Outlines'), PDFDict).lookup(name('First'), PDFDict)
  expect(first.lookup(name('Dest'), PDFArray).get(0)).toBe(doc.getPage(0).ref)
  const dangling = [...(await everything(await doc.save())).matchAll(/(\d+) 0 R/g)].filter(([, n]) => !doc.context.lookup(PDFRef.of(Number(n))))
  expect(dangling).toEqual([])
})

test('las etiquetas de accesibilidad de la página quitada también se van', async () => {
  const source = await pages(2)
  const { context } = source
  const tag = (text: string, i: number) => context.register(context.obj({ S: 'P', Pg: source.getPage(i).ref, K: 0, ActualText: PDFString.of(text) }))
  const [good, bad] = [tag('visible', 0), tag('SECRETO', 1)]
  const section = context.register(context.obj({ S: 'Sect', K: [good, bad] }))
  source.catalog.set(name('StructTreeRoot'), context.obj({ K: [section], ParentTree: { Nums: [0, [good], 1, [bad]] } }))
  const { bytes } = await remove(source, [1])
  expect(await everything(bytes)).toContain('visible')
  expect(await everything(bytes)).not.toContain('SECRETO')
})

test('acierta con recuentos internos equivocados y con atributos heredados', async () => {
  const source = await pages(4)
  const { context } = source
  const root = source.catalog.Pages()
  const refs = source.getPages().map((page) => page.ref)
  const branch = (kids: PDFRef[], more: Record<string, any>) => {
    const tree = PDFPageTree.withContext(context, source.catalog.get(name('Pages')) as PDFRef)
    for (const [key, value] of Object.entries({ Kids: kids, Count: 7, ...more })) tree.set(name(key), context.obj(value as any))
    const ref = context.register(tree)
    for (const kid of kids) context.lookup(kid, PDFDict).set(name('Parent'), ref)
    return ref
  }
  for (const page of source.getPages()) page.node.delete(name('MediaBox'))
  root.set(name('Kids'), context.obj([branch(refs.slice(0, 2), { MediaBox: [0, 0, 200, 400] }), branch(refs.slice(2), { MediaBox: [0, 0, 300, 400], Rotate: 90 })]))
  root.set(name('Count'), PDFNumber.of(9))
  const { bytes, doc } = await remove(await PDFDocument.load(await source.save()), [1, 2])
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 4'])
  expect(doc.getPages().map((page) => [page.getWidth(), page.getRotation().angle])).toEqual([[200, 0], [300, 90]])
})

test('avisa si el documento estaba firmado', async () => {
  const source = await pages(1)
  const sign = (more: object) => source.context.obj({ Fields: [source.context.register(source.context.obj({ FT: 'Sig', ...more }))] })
  const input = file(new Uint8Array(), 'f.pdf')
  source.catalog.set(name('AcroForm'), sign({}))
  expect(lossWarnings(input, source)).toEqual([])
  source.catalog.set(name('AcroForm'), sign({ V: { Type: 'Sig' } }))
  expect(lossWarnings(input, source)).toEqual(['La firma digital de f.pdf deja de ser válida.'])
})
