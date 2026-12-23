import { randomBytes } from 'node:crypto'
import { PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib'
import { expect, test, vi } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { textOf } from '../../../tests/fixtures/read'
import type { InputFile } from '../../core/types'
import { dividirPdf, type SplitValue } from './index'
import { run } from './run'

async function split(input: InputFile, options: SplitValue) {
  const progress = vi.fn()
  const { pageCount } = input.pageCount ? input : { pageCount: (await PDFDocument.load(input.bytes)).getPageCount() }
  const result = await run([{ ...input, pageCount }], options, { signal: new AbortController().signal, progress })
  const texts = await Promise.all(result.files.map(({ bytes }) => textOf(bytes)))
  return { ...result, names: result.files.map(({ name }) => name), texts, progress }
}

/** Páginas con texto y con relleno que no se puede comprimir, de los bytes indicados. */
async function heavy(...sizes: number[]): Promise<InputFile> {
  const doc = await PDFDocument.load(await makePdf({ pages: sizes.length }))
  sizes.forEach((size, i) => {
    const stream = doc.context.stream(randomBytes(size), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 })
    const page = doc.getPage(i)
    page.node.setXObject(PDFName.of('Relleno'), doc.context.register(stream))
    page.node.addContentStream(doc.context.register(doc.context.stream('/Relleno Do')))
  })
  return file(await doc.save(), 'informe.pdf')
}

const five = file(await makePdf({ pages: 5 }), 'informe.pdf')

test('cada N páginas', async () => {
  const { names, texts, zipName, warnings, progress } = await split(five, { mode: 'cada', every: 2 })
  expect(names).toEqual(['informe_1-2.pdf', 'informe_3-4.pdf', 'informe_5.pdf'])
  expect(texts).toEqual([['Página 1', 'Página 2'], ['Página 3', 'Página 4'], ['Página 5']])
  expect(zipName).toBe('informe_dividido.zip')
  expect(warnings).toEqual([])
  expect(progress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]])
})

test('los rangos pueden repetir páginas e ir en cualquier orden', async () => {
  const ranges: [number, number][] = [[3, 5], [1, 3]]
  const apart = await split(five, { mode: 'rangos', ranges, merge: false })
  expect(apart.names).toEqual(['informe_3-5.pdf', 'informe_1-3.pdf'])
  expect(apart.texts[1]).toEqual(['Página 1', 'Página 2', 'Página 3'])
  const together = await split(five, { mode: 'rangos', ranges, merge: true })
  expect(together.names).toEqual(['informe_dividido.pdf'])
  expect(together.texts).toEqual([[3, 4, 5, 1, 2, 3].map((n) => `Página ${n}`)])
})

test('las páginas sueltas salen aparte o juntas', async () => {
  const apart = await split(five, { mode: 'paginas', pages: [1, 3], merge: false })
  expect(apart.names).toEqual(['informe_1.pdf', 'informe_3.pdf'])
  expect(apart.texts).toEqual([['Página 1'], ['Página 3']])
  const together = await split(five, { mode: 'paginas', pages: [1, 3], merge: true })
  expect(together.texts).toEqual([['Página 1', 'Página 3']])
})

test('por tamaño, ningún PDF se pasa y no falta ni se repite ninguna página', async () => {
  const maxBytes = 50_000
  const input = await heavy(20_000, 20_000, 5_000, 45_000, 10_000, 10_000)
  const { files, texts, names, warnings, progress } = await split(input, { mode: 'tamano', maxBytes })
  expect(files.every(({ bytes }) => bytes.length <= maxBytes)).toBe(true)
  expect(texts.flat()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Página ${n}`))
  // Cada tramo es tan largo como se puede.
  expect(names).toEqual(['informe_1-3.pdf', 'informe_4.pdf', 'informe_5-6.pdf'])
  expect(warnings).toEqual([])
  expect(progress).toHaveBeenLastCalledWith(6, 6)
})

test('por tamaño, una página demasiado grande sale sola y se avisa', async () => {
  const { names, warnings } = await split(await heavy(1_000, 80_000, 1_000), { mode: 'tamano', maxBytes: 50_000 })
  expect(names).toEqual(['informe_1.pdf', 'informe_2.pdf', 'informe_3.pdf'])
  expect(warnings).toContain('La página 2 supera por sí sola el tamaño máximo.')
})

test('por tamaño, las páginas demasiado grandes se avisan juntas', async () => {
  const { warnings } = await split(await heavy(9_000, 9_000, 100, 9_000), { mode: 'tamano', maxBytes: 5_000 })
  expect(warnings).toEqual(['Las páginas 1-2,4 superan por sí solas el tamaño máximo.'])
})

test('por tamaño, si cabe entero no pierde los campos', async () => {
  const bytes = await (await PDFDocument.load(await makePdf({ pages: 2, formValue: 'Himar' }))).save({ useObjectStreams: false })
  const { names, warnings, files } = await split(file(bytes, 'ficha.pdf'), { mode: 'tamano', maxBytes: bytes.length - 1 })
  expect(names).toEqual(['ficha_1-2.pdf'])
  expect(warnings).toEqual([])
  expect((await PDFDocument.load(files[0]!.bytes)).getForm().getFields()).toHaveLength(1)
})

test('por tamaño, encuentra tramos largos con pocos intentos', async () => {
  const input = await heavy(...Array(60).fill(3_000))
  const { files, texts } = await split(input, { mode: 'tamano', maxBytes: 80_000 })
  expect(texts.flat()).toHaveLength(60)
  expect(files).toHaveLength(3)
})

test('si sale un solo PDF conserva los campos, y si salen varios se avisa', async () => {
  const input = file(await makePdf({ pages: 3, formValue: 'Himar' }), 'ficha.pdf')
  const one = await split(input, { mode: 'rangos', ranges: [[1, 2]], merge: false })
  expect(one.names).toEqual(['ficha_1-2.pdf'])
  expect((await PDFDocument.load(one.files[0]!.bytes)).getForm().getTextField('campo').getText()).toBe('Himar')
  expect(one.warnings).toEqual([])
  const several = await split(input, { mode: 'cada', every: 1 })
  expect(several.texts[0]![0]).toContain('Himar')
  expect(several.warnings).toEqual(['Los campos rellenables de ficha.pdf ahora son texto fijo.'])
})

test('un enlace funciona en cada PDF en el que está su página', async () => {
  const source = await PDFDocument.load(await makePdf({ pages: 3 }))
  const link = { Type: 'Annot', Subtype: 'Link', Dest: PDFString.of('fin') }
  source.getPage(0).node.set(PDFName.of('Annots'), source.context.obj([link]))
  source.catalog.set(PDFName.of('Names'), source.context.obj({ Dests: { Names: [PDFString.of('fin'), [source.getPage(1).ref, 'Fit']] } }))
  const ranges: [number, number][] = [[1, 1], [1, 2], [1, 3]]
  const { files } = await split(file(await source.save()), { mode: 'rangos', ranges, merge: false })
  const targets = await Promise.all(files.map(async ({ bytes }) => {
    const doc = await PDFDocument.load(bytes)
    const annots = doc.getPage(0).node.Annots()!
    return annots.size() === 0 ? null : String(annots.lookup(0)).includes(String(doc.getPage(1).ref))
  }))
  expect(targets).toEqual([null, true, true])
})

test('explica qué falta para poder dividir', () => {
  const input = [{ ...five, pageCount: 5 }]
  const reason = (options: SplitValue) => dividirPdf.validate(options, input)
  expect(reason(dividirPdf.defaults(input))).toBe('Escribe al menos un rango.')
  expect(reason({ mode: 'rangos', ranges: [[1, 2]], merge: false })).toBeNull()
  expect(reason({ mode: 'rangos', ranges: [[1, 2]], merge: false, error: 'x' })).toBe('Corrige lo que has escrito.')
  expect(reason({ mode: 'paginas', pages: [], merge: true })).toBe('Marca al menos una página.')
  expect(reason({ mode: 'cada', every: 0 })).toBe('Escribe cuántas páginas tendrá cada PDF.')
  expect(reason({ mode: 'cada', every: 4 })).toBeNull()
  expect(reason({ mode: 'cada', every: 5 })).toBe('Escribe menos páginas de las que tiene el documento.')
  expect(reason({ mode: 'tamano', maxBytes: 0 })).toBe('Escribe el tamaño máximo.')
  expect(reason({ mode: 'tamano', maxBytes: 100 })).toBeNull()
  expect(reason({ mode: 'tamano', maxBytes: 1e6 })).toBe('El documento ya ocupa menos de ese tamaño.')
})
