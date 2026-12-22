import { expect, test } from 'vitest'
import { toolInfos as tools } from '../tools/info'
import { searchTools } from '../tools/search'

const ids = (query: string) => searchTools(query, tools).map((t) => t.id)

test('encuentra por nombre sin distinguir acentos ni mayúsculas', () => {
  expect(ids('paginas')).toContain('eliminar-paginas')
  expect(searchTools('PÁGINAS', tools)).toEqual(searchTools('paginas', tools))
})

test('encuentra por palabra clave', () => {
  expect(ids('juntar')).toEqual(['unir-pdf'])
})

test('exige todas las palabras', () => {
  expect(ids('pdf jpg')).toEqual(['jpg-a-pdf', 'pdf-a-jpg'])
})

test('sin texto devuelve todo y sin coincidencias, nada', () => {
  expect(ids('  ')).toHaveLength(tools.length)
  expect(ids('zzz')).toEqual([])
})

test('«pdf» sirve para todas y el plural de imagen se entiende', () => {
  expect(ids('pdf')).toHaveLength(tools.length)
  expect(ids('eliminar pdf')).toEqual(['eliminar-paginas'])
  expect(ids('unir pdfs')).toEqual(['unir-pdf'])
  expect(ids('s').length).toBeLessThan(tools.length)
  expect(ids('fotos')).toEqual(['jpg-a-pdf', 'pdf-a-jpg'])
  expect(ids('imágenes')).toEqual(['jpg-a-pdf', 'pdf-a-jpg'])
})
