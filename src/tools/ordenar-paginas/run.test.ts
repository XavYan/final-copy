import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, vi } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { textOf } from '../../../tests/fixtures/read'
import type { InputFile } from '../../core/types'
import { ordenarPaginas } from './index'
import { run } from './run'

const a = { ...file(await makePdf({ pages: 3 }), 'a.pdf'), pageCount: 3 }
const b = { ...file(await makePdf({ pages: 2, size: [200, 100] }), 'b.pdf'), pageCount: 2 }

async function sort(files: InputFile[], sequence: [InputFile, number][]) {
  const progress = vi.fn()
  const options = { sequence: sequence.map(([{ id }, page]) => ({ fileId: id, page })) }
  const result = await run(files, options, { signal: new AbortController().signal, progress })
  return { ...result, bytes: result.files[0]!.bytes, progress }
}

test('deja las páginas elegidas en su nuevo orden', async () => {
  const { files, bytes, warnings, progress } = await sort([a], [[a, 3], [a, 1]])
  expect(files).toHaveLength(1)
  expect(files[0]).toMatchObject({ name: 'a_ordenado.pdf', mime: 'application/pdf' })
  expect(await textOf(bytes)).toEqual(['Página 3', 'Página 1'])
  expect(warnings).toEqual([])
  expect(progress).toHaveBeenLastCalledWith(2, 2)
})

test('mezcla páginas de varios archivos', async () => {
  const { files, bytes, progress } = await sort([a, b], [[b, 2], [a, 3], [b, 1], [a, 2]])
  expect(files[0]!.name).toBe('a_ordenado.pdf')
  expect(await textOf(bytes)).toEqual(['Página 2', 'Página 3', 'Página 1', 'Página 2'])
  const doc = await PDFDocument.load(bytes)
  expect(doc.getPages().map((page) => page.getWidth())).toEqual([200, 300, 200, 300])
  expect(progress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]])
})

test('el resultado se llama como el primer archivo del que queda alguna página', async () => {
  expect((await sort([a, b], [[b, 2]])).files[0]!.name).toBe('b_ordenado.pdf')
})

test('con un solo archivo se conservan sus campos, y con varios se avisa de que son texto fijo', async () => {
  const form = file(await makePdf({ pages: 2, formValue: 'Himar' }), 'ficha.pdf')
  const alone = await sort([form, b], [[form, 2], [form, 1]])
  expect((await PDFDocument.load(alone.bytes)).getForm().getTextField('campo').getText()).toBe('Himar')
  expect(alone.warnings).toEqual([])
  const mixed = await sort([form, b], [[b, 1], [form, 1]])
  expect((await textOf(mixed.bytes))[1]).toContain('Himar')
  expect(mixed.warnings).toEqual(['Los campos rellenables de ficha.pdf ahora son texto fijo.'])
})

test('no avisa de los campos si no están en las páginas elegidas', async () => {
  const form = file(await makePdf({ pages: 2, formValue: 'Himar' }), 'ficha.pdf')
  expect((await sort([form, b], [[b, 1], [form, 2]])).warnings).toEqual([])
})

test('pide dejar alguna página', () => {
  expect(ordenarPaginas.validate({ sequence: [] }, [a])).toBe('Deja al menos una página.')
  expect(ordenarPaginas.validate(ordenarPaginas.defaults([a]), [a])).toBeNull()
})

test('al añadir otro archivo se respeta lo ya ordenado y quitado', () => {
  const start = ordenarPaginas.defaults([a])
  const changed = { ...start, sequence: [start.sequence[2]!, start.sequence[0]!] }
  const pages = ordenarPaginas.adapt!(changed, [a, b]).sequence.map(({ fileId, page }) => `${fileId === a.id ? 'a' : 'b'}${page}`)
  expect(pages).toEqual(['a3', 'a1', 'b1', 'b2'])
})
