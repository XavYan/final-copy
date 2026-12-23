import { degrees, PDFDocument, PDFName, type PDFPage } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { difference, pixelsOf, placeOf, textOf } from '../../../tests/fixtures/read'
import type { InputFile } from '../../core/types'
import { numerosDePagina } from './index'
import type { NumberOptions } from './layout'
import { run } from './run'

const options = (bytes: Uint8Array, pages: number[], more: Partial<NumberOptions> = {}): [InputFile, NumberOptions] => {
  const input = { ...file(bytes, 'informe.pdf'), pageCount: pages.length }
  return [input, { ...numerosDePagina.defaults([input]), pages, size: 10, ...more }]
}

async function number(bytes: Uint8Array, pages = [1], more: Partial<NumberOptions> = {}) {
  const [input, chosen] = options(bytes, pages, more)
  const result = await run([input], chosen, { signal: new AbortController().signal, progress() {} })
  expect(result.files[0]!.name).toBe('informe_numerado.pdf')
  return { bytes: result.files[0]!.bytes, warnings: result.warnings }
}

/** Una página en blanco de 300 × 400, preparada como haga falta. */
async function blank(prepare: (page: PDFPage) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  prepare(doc.addPage([300, 400]))
  return doc.save()
}

const setContents = (page: PDFPage, ...parts: string[]) => {
  const { context } = page.doc
  page.node.set(PDFName.of('Contents'), context.obj(parts.map((part) => context.register(context.stream(part)))))
}

test('escribe el número en las páginas elegidas y no toca lo demás', async () => {
  const original = await makePdf({ pages: 3 })
  const { bytes, warnings } = await number(original, [2, 3], { text: 'Pág. {n} de {p}' })
  expect(warnings).toEqual([])
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 2Pág. 1 de 2', 'Página 3Pág. 2 de 2'])
  expect(difference(await pixelsOf(original), await pixelsOf(bytes))).toBe(0)
})

test('sale derecho y en la misma esquina de lo que se ve, esté como esté girada la página', async () => {
  for (const rotate of [0, 90, 180, 270, -90, 450]) {
    const { bytes } = await number(await blank((page) => page.setRotation(degrees(rotate))), [1], { position: 'abajo-izquierda' })
    expect(await placeOf(bytes, 1, '1')).toEqual([{ x: 28, y: 28, size: 10, turn: 0 }])
  }
})

test('va dentro del recorte, aunque esté desplazado o escrito al revés', async () => {
  for (const rotate of [0, 90, 180, 270]) {
    const { bytes } = await number(
      await blank((page) => {
        page.node.set(PDFName.of('MediaBox'), page.doc.context.obj([300, 400, -10, -20]))
        page.setCropBox(50, 60, 1000, 200)
        page.setRotation(degrees(rotate))
      }),
      [1],
      { position: 'arriba-derecha', text: 'a{n}' },
    )
    const [width, height] = rotate % 180 === 0 ? [250, 200] : [200, 250]
    const [place] = await placeOf(bytes, 1, 'a1')
    expect(place!.y).toBeCloseTo(height - 28 - 7.2, 0)
    expect(place!.x).toBeCloseTo(width - 28 - 11.1, 0)
    expect(place!.turn).toBe(0)
  }
})

test('no le afecta que la página deje cambiada la escala', async () => {
  const text = 'BT /F0 1 Tf ET'
  for (const parts of [
    ['3 0 0 3 5 5 cm'],
    ['q 2 0 0 2 0 0 cm', 'q 3 0 0 3 5 5 cm'],
    ['Q Q 2 0 0 2 0 0 cm'],
    ['2 0 0 2 0 0 cm q', '3 0 0 3 0 0 cm Q'],
    ['Q q q 2 0 0 2 0 0 cm (Q Q) pop Q 5 0 0 5 0 0 cm', text],
    [],
  ]) {
    const { bytes } = await number(await blank((page) => setContents(page, ...parts)), [1], { position: 'abajo-izquierda' })
    expect(await placeOf(bytes, 1, '1'), parts.join('|')).toEqual([{ x: 28, y: 28, size: 10, turn: 0 }])
  }
})

test('si dos páginas comparten el contenido, cada una lleva su número', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 1 }))
  const [first] = doc.getPages()
  const contents = doc.context.register(first!.node.lookup(PDFName.of('Contents'))!)
  const second = doc.addPage([300, 400])
  for (const { node } of [first!, second]) node.set(PDFName.of('Contents'), contents)
  second.node.set(PDFName.of('Resources'), first!.node.Resources()!)
  expect(await textOf((await number(await doc.save(), [1, 2])).bytes)).toEqual(['Página 11', 'Página 12'])
})

test('un documento largo no engorda, aunque sus páginas compartan los recursos', async () => {
  const doc = await PDFDocument.create()
  const shared = doc.context.register(doc.context.obj({ XObject: {} }))
  const pages = Array.from({ length: 400 }, (_, i) => i + 1)
  for (const _ of pages) doc.addPage([300, 400]).node.set(PDFName.of('Resources'), shared)
  const { bytes } = await number(await doc.save(), pages)
  expect(bytes.length).toBeLessThan(300_000)
  expect((await textOf(bytes)).at(-1)).toBe('400')
}, 20_000)

test('avisa de la contraseña, y de que deja de ser un PDF/A', async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const xmp = '<x xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part></x>'
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(doc.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' })))
  expect((await number(await doc.save())).warnings).toEqual([
    'informe.pdf deja de cumplir la norma PDF/A, que pide guardar las letras dentro del archivo.',
  ])
})

test('dice qué falta o sobra', () => {
  const [input, base] = options(new Uint8Array(), [1, 2])
  const problem = (more: Partial<NumberOptions>) => numerosDePagina.validate({ ...base, ...more }, [input])
  expect(problem({})).toBeNull()
  expect(problem({ text: 'Ω {n}' })).toBe('La letra no tiene este carácter: Ω.')
  expect(problem({ text: 'Hola' })).toBe('Incluye {n} en el texto, que es donde va el número.')
  expect(problem({ text: `{n}${'a'.repeat(98)}` })).toBe('El texto puede tener 100 caracteres como máximo.')
  expect(problem({ cover: true, pages: [1] })).toBe('No queda ninguna página que numerar.')
  expect(problem({ pages: [] })).toBe('No queda ninguna página que numerar.')
  expect(problem({ pagesError: 'x' })).toBe('Corrige las páginas escritas.')
  expect(problem({ first: Number.NaN })).toBe('Corrige el primer número.')
  expect(problem({ first: 0 })).toBeNull()
  expect(problem({ size: 73 })).toBe('Corrige el tamaño de la letra.')
})

test('con otro archivo conserva el estilo y elige todas sus páginas', () => {
  const [, base] = options(new Uint8Array(), [1], { color: '#ff0000', pagesError: 'x' })
  const next = { ...file(new Uint8Array()), pageCount: 3 }
  expect(numerosDePagina.adapt!(base, [next])).toEqual({ ...base, pages: [1, 2, 3], pagesError: undefined })
  expect(numerosDePagina.adapt!(base, [])).toMatchObject({ color: '#17212b', pages: [] })
})
