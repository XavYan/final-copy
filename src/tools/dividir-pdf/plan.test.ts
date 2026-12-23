import { expect, test } from 'vitest'
import { planSplit } from './plan'

test('cada N páginas, y las que sobran al final', () => {
  expect(planSplit({ mode: 'cada', every: 2 }, 5)).toEqual([[1, 2], [3, 4], [5]])
  expect(planSplit({ mode: 'cada', every: 9 }, 5)).toEqual([[1, 2, 3, 4, 5]])
  expect(planSplit({ mode: 'cada', every: 0 }, 5)).toEqual([])
})

test('por rangos, cada uno aparte o todos juntos', () => {
  const ranges: [number, number][] = [[1, 2], [4, 5]]
  expect(planSplit({ mode: 'rangos', ranges, merge: false }, 5)).toEqual([[1, 2], [4, 5]])
  expect(planSplit({ mode: 'rangos', ranges, merge: true }, 5)).toEqual([[1, 2, 4, 5]])
  expect(planSplit({ mode: 'rangos', ranges: [], merge: true }, 5)).toEqual([])
})

test('por páginas, cada una aparte o todas juntas', () => {
  expect(planSplit({ mode: 'paginas', pages: [1, 3], merge: false }, 5)).toEqual([[1], [3]])
  expect(planSplit({ mode: 'paginas', pages: [1, 3], merge: true }, 5)).toEqual([[1, 3]])
})
