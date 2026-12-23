import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFPageTree, PDFRef, PDFString } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { file, makePdf } from '../../tests/fixtures/make'
import { labelsOf, textOf } from '../../tests/fixtures/read'
import { appendPages, destinationPairs } from './copy'
import { openPdf, savePdf } from './pdf'
import { arrangePages, removePages } from './removePages'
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

/** Dos páginas que comparten una sola lista de recursos, como las de LibreOffice. */
async function shared() {
  const source = await PDFDocument.create()
  const { context } = source
  const form = (text: string, more = {}) => context.register(context.stream(text, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 99, 99], ...more }))
  const inner = form('(PROFUNDO) Tj')
  const resources = context.register(context.obj({}))
  const dict = context.obj({
    'Im 1': form('(publico) Tj'),
    Dentro: form('/Hondo Do'),
    Hondo: form('(hondo) Tj'),
    Im2: form('/Fondo Do (SECRETO) Tj', { Resources: { XObject: { Fondo: inner } } }),
    Propio: form('/Uno Do', { Resources: { XObject: { Uno: form('(uno) Tj'), Dos: form('(NO USADO) Tj') } } }),
  })
  context.lookup(resources, PDFDict).set(name('XObject'), dict)
  for (const code of ['/Im#201 Do /Dentro Do /Propio Do', '/Im2 Do']) {
    const page = source.addPage()
    page.node.set(name('Contents'), context.register(context.stream(code)))
    page.node.set(name('Resources'), resources)
  }
  return source
}
const secrets = /SECRETO|PROFUNDO|NO USADO/

test('tampoco queda lo de la página quitada cuando el documento comparte los recursos', async () => {
  const source = await shared()
  // LibreOffice también usa esa lista para el formulario.
  source.catalog.set(name('AcroForm'), source.context.obj({ Fields: [], DR: source.getPage(0).node.get(name('Resources'))! }))
  const { bytes } = await remove(source, [1])
  const left = await everything(bytes)
  expect(left).not.toMatch(secrets)
  for (const needed of ['publico', 'hondo', '(uno)']) expect(left).toContain(needed)
})

test('al copiar una página tampoco van detrás los recursos de las demás', async () => {
  const target = await PDFDocument.create()
  await appendPages(target, await shared(), [0])
  const left = await everything(await target.save())
  expect(left).not.toMatch(secrets)
  for (const needed of ['publico', 'hondo', '(uno)']) expect(left).toContain(needed)
})

test('las tramas y máscaras sin recursos propios conservan lo que usan de la página', async () => {
  const source = await pages(2)
  const { context } = source
  const form = (code: string, more = {}) => context.register(context.stream(code, { BBox: [0, 0, 9, 9], ...more }))
  const { node } = source.getPage(0)
  node.set(name('Contents'), form('/T scn /G1 gs'))
  node.set(name('Resources'), context.obj({
    XObject: { A: form('(uno) Tj', { Subtype: 'Form' }), B: form('(dos) Tj', { Subtype: 'Form' }), C: form('(tres) Tj', { Subtype: 'Form' }) },
    Pattern: { T: form('/A Do', { PatternType: 1 }) },
    ExtGState: { G1: { SMask: { S: 'Alpha', G: form('/B Do', { Subtype: 'Form' }) } } },
  }))
  const left = await everything((await remove(source, [1])).bytes)
  expect(left).toContain('(uno)')
  expect(left).toContain('(dos)')
  expect(left).not.toContain('(tres)')
})

test.each([{ Filter: 'Crypt' }, { Filter: 'FlateDecode', DecodeParms: { Predictor: 12, Columns: 5 } }])('si el contenido no se puede leer, los recursos se dejan como están: %o', async (more) => {
  const source = await shared()
  const raro = source.context.flateStream('/Im#201 Do', more)
  source.getPage(0).node.set(name('Contents'), source.context.register(raro))
  const { bytes } = await remove(source, [1])
  expect(await everything(bytes)).toContain('publico')
})

test('un campo que comparten una página quitada y otra que sigue se conserva', async () => {
  const source = await pages(2)
  const field = source.getForm().createTextField('comun')
  field.setText('sigo aquí')
  field.addToPage(source.getPage(0), { x: 10, y: 10 })
  source.getPage(1).node.set(name('Annots'), source.getPage(0).node.get(name('Annots'))!)
  const { doc } = await remove(source, [1])
  expect(doc.getForm().getTextField('comun').getText()).toBe('sigo aquí')
  expect(doc.getPage(0).node.lookup(name('Annots'), PDFArray).lookup(0)).toBeInstanceOf(PDFDict)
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

/** Índice lateral a partir de `[título, página, hijos]`. Los plegados llevan un corchete delante. */
type Entry = [string, number, Entry[]?]
function outline(source: PDFDocument, entries: Entry[]): void {
  const { context } = source
  const build = (list: Entry[], parent: PDFRef) => {
    const refs = list.map(() => context.nextRef())
    list.forEach(([title, page, kids], i) => {
      const dict = context.obj({ Title: PDFString.of(title), Parent: parent, Dest: PDFString.of(`destino ${title}`) })
      if (i > 0) dict.set(name('Prev'), refs[i - 1]!)
      if (refs[i + 1]) dict.set(name('Next'), refs[i + 1]!)
      context.assign(refs[i]!, dict)
      names.push(PDFString.of(`destino ${title}`))
      names.push(context.obj([source.getPage(page).ref, 'Fit']))
      if (kids) add(dict, kids, refs[i]!, title.startsWith('['))
    })
    return refs
  }
  const add = (dict: PDFDict, kids: Entry[], ref: PDFRef, folded: boolean) => {
    const refs = build(kids, ref)
    dict.set(name('First'), refs[0]!)
    dict.set(name('Last'), refs.at(-1)!)
    dict.set(name('Count'), PDFNumber.of(folded ? -kids.length : kids.length))
  }
  const names = context.obj([]) as PDFArray
  const leaf = { Limits: [PDFString.of('destino SECRETO'), PDFString.of('destino Uno')], Names: names }
  const root = context.register(context.obj({}))
  add(context.lookup(root, PDFDict), entries, root, false)
  source.catalog.set(name('Outlines'), root)
  source.catalog.set(name('Names'), context.obj({ Dests: { Kids: [context.register(context.obj(leaf))] } }))
}
function titles(parent: PDFDict | undefined): unknown[] {
  const found: unknown[] = []
  let previous: PDFDict | undefined
  for (let item = parent?.lookupMaybe(name('First'), PDFDict); item; item = item.lookupMaybe(name('Next'), PDFDict)) {
    expect(item.lookup(name('Prev'))).toBe(previous)
    const title = item.lookup(name('Title'), PDFString).asString()
    found.push(item.has(name('First')) ? [title, item.lookup(name('Count'), PDFNumber).asNumber(), titles(item)] : title)
    previous = item
  }
  expect(parent?.lookup(name('Last'))).toBe(previous)
  return found
}
const outlineOf = (doc: PDFDocument) => doc.catalog.lookupMaybe(name('Outlines'), PDFDict)

test('el índice lateral pierde solo lo que lleva a páginas quitadas', async () => {
  const source = await pages(3)
  source.setTitle('Memoria anual')
  outline(source, [
    ['Uno', 0, [['Uno A', 0], ['SECRETO', 1]]],
    ['Dos SECRETO', 1],
    ['Dos', 1, [['Dos A', 2]]],
    ['[Tres', 2, [['SECRETO B', 1], ['Tres A', 2]]],
  ])
  const { bytes, doc } = await remove(source, [1])
  expect(doc.getTitle()).toBe('Memoria anual')
  expect(titles(outlineOf(doc))).toEqual([['Uno', 1, ['Uno A']], ['Dos', 1, ['Dos A']], ['[Tres', -1, ['Tres A']]])
  expect(outlineOf(doc)!.lookup(name('Count'), PDFNumber).asNumber()).toBe(5)
  const left = await everything(bytes)
  expect(left).not.toContain('SECRETO')
  expect(left).not.toContain('null')
  const dangling = [...left.matchAll(/(\d+) 0 R/g)].filter(([, n]) => !doc.context.lookup(PDFRef.of(Number(n))))
  expect(dangling).toEqual([])
})

test('si no queda ninguna entrada, el índice lateral desaparece', async () => {
  const source = await pages(2)
  outline(source, [['Dos', 1]])
  source.catalog.set(name('OpenAction'), source.context.obj([source.getPage(1).ref, 'Fit']))
  const { doc } = await remove(source, [1])
  expect(outlineOf(doc)).toBeUndefined()
  expect(doc.catalog.has(name('OpenAction'))).toBe(false)
})

test('los enlaces a un destino con nombre siguen funcionando', async () => {
  const source = await pages(3)
  outline(source, [['Ñandú', 2], ['Dos', 1]])
  const { doc } = await remove(source, [1])
  const dest = outlineOf(doc)!.lookup(name('First'), PDFDict).lookup(name('Dest'))
  const [key, target] = destinationPairs(doc)[0]!
  expect(destinationPairs(doc)).toHaveLength(1)
  expect(key.toString()).toBe(dest!.toString())
  expect(doc.context.lookup(target, PDFArray).get(0)).toBe(doc.getPage(1).ref)
})

test('se puede cambiar el orden sin perder nada', async () => {
  const source = await pages(3)
  source.catalog.set(name('PageLabels'), source.context.obj({ Nums: [0, { S: 'r' }] }))
  source.getForm().createTextField('campo').addToPage(source.getPage(2))
  const doc = await openPdf(file(await source.save()))
  arrangePages(doc, [2, 0])
  const bytes = await savePdf(doc)
  expect(await textOf(bytes)).toEqual(['Página 3', 'Página 1'])
  expect(await labelsOf(bytes)).toEqual(['iii', 'i'])
  expect((await PDFDocument.load(bytes)).getForm().getFields()).toHaveLength(1)
})

test('cada página conserva su propia numeración', async () => {
  const source = await pages(5)
  source.catalog.set(name('PageLabels'), source.context.obj({ Nums: [0, { S: 'r' }, 2, { S: 'D', St: 10 }] }))
  const { bytes } = await remove(source, [0, 3])
  expect(await labelsOf(bytes)).toEqual(['ii', '10', '12'])
})

test('muchos destinos con nombre no lo hacen lento', async () => {
  const source = await pages(300)
  const { context } = source
  outline(source, Array.from({ length: 5000 }, (_, i): Entry => [`t${i}`, i % 300]))
  for (const page of source.getPages()) page.node.set(name('Annots'), context.obj([{ Type: 'Annot', Subtype: 'Link', Dest: PDFString.of('destino t7') }]))
  const doc = await openPdf(file(await source.save()))
  const start = performance.now()
  removePages(doc, [0])
  expect(performance.now() - start).toBeLessThan(3000)
}, 20_000)

test('las etiquetas de accesibilidad de la página quitada también se van', async () => {
  const source = await pages(2)
  const { context } = source
  const tag = (text: string, i: number) => context.register(context.obj({ S: 'P', Pg: source.getPage(i).ref, K: 0, ActualText: PDFString.of(text) }))
  const [good, bad] = [tag('visible', 0), tag('SECRETO', 1)]
  const section = context.register(context.obj({ S: 'Sect', K: [good, bad] }))
  source.catalog.set(name('StructTreeRoot'), context.obj({ K: [section], ParentTree: { Nums: [0, [good], 1, [bad]] } }))
  const { bytes } = await remove(source, [1])
  expect(await everything(bytes)).toContain('visible')
  expect(await everything(bytes)).not.toMatch(/K \[[^\]]*null/)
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
