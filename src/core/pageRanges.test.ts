import { expect, test } from 'vitest'
import { formatPages, parsePages } from './pageRanges'

test('lee páginas sueltas y rangos', () => {
  expect(parsePages('1,5-8', 10)).toEqual({ pages: [1, 5, 6, 7, 8] })
  expect(parsePages(' 3 - 4 , 3', 10)).toEqual({ pages: [3, 4] })
  expect(parsePages('8,1–2', 10)).toEqual({ pages: [8, 1, 2] })
  expect(parsePages('10-10', 10)).toEqual({ pages: [10] })
})

test('avisa de las páginas que no existen', () => {
  expect(parsePages('9-12', 10)).toEqual({ error: 'La página 12 no existe. El documento tiene 10.' })
  expect(parsePages('0', 10)).toEqual({ error: 'La página 0 no existe. El documento tiene 10.' })
  expect(parsePages('0-3', 10)).toEqual({ error: 'La página 0 no existe. El documento tiene 10.' })
  expect(parsePages('1-999999999999', 10)).toEqual({ error: 'La página 999999999999 no existe. El documento tiene 10.' })
})

test('avisa de los rangos al revés', () => {
  expect(parsePages('8-5', 10)).toEqual({ error: 'El rango 8-5 está al revés.' })
})

test.each(['a', '', ' ', '1,', '1,,2', '1-', '-3', '1-2-3', '1 2', '1.5'])('no entiende «%s»', (text) => {
  expect(parsePages(text, 10)).toEqual({ error: 'Escribe páginas como 1,5-8.' })
})

test('escribe las páginas de forma breve y sin cambiar el orden', () => {
  expect(formatPages([1, 5, 6, 7, 8])).toBe('1,5-8')
  expect(formatPages([])).toBe('')
  for (const pages of [[3, 1, 2], [4, 3, 2], [1, 2], [10, 1]]) {
    expect(parsePages(formatPages(pages), 10)).toEqual({ pages })
  }
})
