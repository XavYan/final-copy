import { expect, test } from 'vitest'
import { type NumberOptions, numbersFor } from './layout'

const base: NumberOptions = {
  position: 'abajo-centro', margin: 28, first: 1, pages: [1, 2, 3], cover: false, facing: false, text: '{n}', letter: 'helvetica', size: 10, color: '#17212b',
}
const a4 = Array.from({ length: 4 }, (): [number, number] => [595, 842])
const numbers = (options: Partial<NumberOptions>) => numbersFor({ ...base, ...options }, a4)
const textos = (options: Partial<NumberOptions>) => numbers(options).map(({ text }) => text)
const anclas = (options: Partial<NumberOptions>) => numbers(options).map(({ anchor }) => anchor)

test('cuenta las páginas elegidas, desde el primer número', () => {
  expect(textos({ text: 'Página {n} de {p}' })).toEqual(['Página 1 de 3', 'Página 2 de 3', 'Página 3 de 3'])
  expect(textos({ first: 5, pages: [3, 4] })).toEqual(['5', '6'])
  expect(textos({ first: 5, pages: [4, 2], text: '{n}-{n}/{p}' })).toEqual(['5-5/6', '6-6/6'])
  expect(numbers({ pages: [4, 2] }).map(({ page }) => page)).toEqual([2, 4])
})

test('la portada no lleva número ni cuenta', () => {
  expect(textos({ text: '{n}/{p}', cover: true })).toEqual(['1/2', '2/2'])
  expect(numbers({ cover: true }).map(({ page }) => page)).toEqual([2, 3])
  expect(textos({ cover: true, pages: [2, 3] })).toEqual(['1', '2'])
})

test('a doble cara, las páginas pares usan el otro lado', () => {
  expect(anclas({ facing: true, position: 'abajo-derecha', pages: [1, 2] })).toEqual(['end', 'start'])
  expect(anclas({ facing: true, position: 'arriba-izquierda', pages: [2, 3] })).toEqual(['end', 'start'])
  expect(anclas({ facing: true, pages: [1, 2] })).toEqual(['middle', 'middle'])
})

test('deja el margen elegido', () => {
  expect(numbers({})[0]).toMatchObject({ x: 297.5, y: 28, anchor: 'middle' })
  expect(numbers({ position: 'abajo-izquierda', margin: 14 })[0]).toMatchObject({ x: 14, y: 14, anchor: 'start' })
  // Por arriba cuenta hasta lo alto de las mayúsculas.
  expect(numbers({ position: 'arriba-derecha', margin: 42 })[0]).toMatchObject({ x: 553, y: 842 - 42 - 7.2, anchor: 'end' })
})
