import { expect, test, vi } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { textOf } from '../../../tests/fixtures/read'
import { eliminarPaginas } from './index'
import { run } from './run'

const informe = { ...file(await makePdf({ pages: 3 }), 'informe.pdf'), pageCount: 3 }
const ctx = { signal: new AbortController().signal, progress: vi.fn() }

test('quita las páginas marcadas', async () => {
  const { files: [out], warnings } = await run([informe], { pages: [2] }, ctx)
  expect(await textOf(out!.bytes)).toEqual(['Página 1', 'Página 3'])
  expect(out!.name).toBe('informe_sin-paginas.pdf')
  expect(warnings).toEqual([])
})

test('abre los protegidos y avisa de que el resultado no tiene contraseña', async () => {
  const protegido = { ...file(await makePdf({ pages: 2, userPassword: 'abc' }), 'p.pdf'), password: 'abc' }
  const { files: [out], warnings } = await run([protegido], { pages: [1] }, ctx)
  expect(await textOf(out!.bytes)).toEqual(['Página 2'])
  expect(warnings).toEqual(['p.pdf tenía contraseña y el resultado no la tiene.'])
})

test('avisa de que se pierden las restricciones de uso', async () => {
  const limitado = file(await makePdf({ pages: 2, ownerPassword: 'jefe' }), 'p.pdf')
  const { warnings } = await run([limitado], { pages: [1] }, ctx)
  expect(warnings).toEqual(['p.pdf tenía restricciones de uso y el resultado no las tiene.'])
})

test('explica por qué no se puede ejecutar', () => {
  const { validate } = eliminarPaginas
  expect(validate({ pages: [1, 2, 3] }, [informe])).toBe('Deja al menos una página.')
  expect(validate({ pages: [] }, [informe])).toBe('Marca las páginas que quieres eliminar.')
  expect(validate({ pages: [1], error: 'x' }, [informe])).toBe('Corrige las páginas escritas.')
  expect(validate({ pages: [1, 3] }, [informe])).toBeNull()
})
