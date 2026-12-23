import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, vi } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { textOf } from '../../../tests/fixtures/read'
import type { InputFile } from '../../core/types'
import { rotarPdf } from './index'
import { run } from './run'
import { applyTurn } from './turns'

const anglesOf = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPages().map((page) => page.getRotation().angle)

async function turn(...entries: [InputFile, number[]][]) {
  const progress = vi.fn()
  const turns = Object.fromEntries(entries.map(([{ id }, added]) => [id, added]))
  const result = await run(entries.map(([input]) => input), { turns }, { signal: new AbortController().signal, progress })
  return { ...result, progress }
}

test('gira solo las páginas indicadas', async () => {
  const a = file(await makePdf({ pages: 2, formValue: 'Himar' }), 'a.pdf')
  const { files, warnings } = await turn([a, [90, 0]])
  expect(files).toHaveLength(1)
  expect(files[0]).toMatchObject({ name: 'a_rotado.pdf', mime: 'application/pdf' })
  expect(await anglesOf(files[0]!.bytes)).toEqual([90, 0])
  expect((await textOf(files[0]!.bytes))[1]).toBe('Página 2')
  expect((await PDFDocument.load(files[0]!.bytes)).getForm().getTextField('campo').getText()).toBe('Himar')
  expect(warnings).toEqual([])
})

test.each([[90, 90, 180], [90, 270, 0], [-90, 90, 0], [180, 270, 90]])('una página a %i, más %i, queda a %i', async (rotate, added, angle) => {
  const { files } = await turn([file(await makePdf({ pages: 1, rotate })), [added]])
  expect(await anglesOf(files[0]!.bytes)).toEqual([angle])
})

test('varios archivos salen en un ZIP, y se avisa de los que no se han girado', async () => {
  const [a, b, c] = await Promise.all(['a.pdf', 'b.pdf', 'c.pdf'].map(async (name) => file(await makePdf({ pages: 1 }), name)))
  const { files, zipName, warnings, progress } = await turn([a!, [90]], [b!, [0]], [c!, [180]])
  expect(files.map(({ name }) => name)).toEqual(['a_rotado.pdf', 'c_rotado.pdf'])
  expect(zipName).toBe('rotados.zip')
  expect(warnings).toEqual(['b.pdf no está en el resultado porque no has girado ninguna de sus páginas.'])
  expect(progress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]])
})

test('gira las páginas que coinciden con el filtro', () => {
  const sizes: [number, number][] = [[595, 842], [842, 595], [500, 500]]
  expect(applyTurn([0, 0, 0], sizes, 90, 'horizontales')).toEqual([0, 90, 0])
  expect(applyTurn([0, 0, 0], sizes, -90, 'verticales')).toEqual([270, 0, 0])
  expect(applyTurn([270, 180, 0], sizes, 90, 'todas')).toEqual([0, 270, 90])
})

test('al añadir o quitar archivos se conservan los giros de los demás', () => {
  const page = (id: string): InputFile => ({ id, name: id, mime: '', bytes: new Uint8Array(), pageCount: 2 })
  expect(rotarPdf.adapt!({ turns: { a: [90, 0], b: [0, 180] } }, [page('b'), page('c')])).toEqual({
    turns: { b: [0, 180], c: [0, 0] },
  })
  expect(rotarPdf.validate({ turns: { a: [0], b: [0, 0] } }, [])).toBe('Gira al menos una página.')
  expect(rotarPdf.validate({ turns: { a: [0], b: [0, 90] } }, [])).toBeNull()
})
