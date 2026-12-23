import { expect, test } from 'vitest'
import { place } from './layout'

test('en A4 y Carta la imagen se centra y se ajusta sin deformarse', () => {
  const a4 = place([800, 400], { orientation: 'vertical', size: 'a4', margin: 20 })
  expect(a4).toMatchObject({ page: [595.28, 841.89], width: 555.28, height: 277.64 })
  expect(a4.x).toBeCloseTo(20)
  expect(a4.y).toBeCloseTo((841.89 - 277.64) / 2)
  expect(place([800, 400], { orientation: 'horizontal', size: 'a4', margin: 20 }).page).toEqual([841.89, 595.28])
  expect(place([800, 400], { orientation: 'vertical', size: 'carta', margin: 0 }).page).toEqual([612, 792])
  const tall = place([100, 1000], { orientation: 'vertical', size: 'carta', margin: 40 })
  expect(tall.height).toBeCloseTo(712)
  expect(tall.width).toBeCloseTo(71.2)
})

test('en Ajustado la página tiene la forma de la imagen', () => {
  const layout = { orientation: 'horizontal', size: 'ajustado', margin: 0 } as const
  expect(place([800, 400], layout)).toEqual({ page: [600, 300], x: 0, y: 0, width: 600, height: 300 })
  expect(place([800, 400], { ...layout, margin: 20 })).toEqual({ page: [640, 340], x: 20, y: 20, width: 600, height: 300 })
  // Los lectores no admiten páginas mayores.
  expect(place([40_000, 400], { ...layout, margin: 20 }).page[0]).toBeCloseTo(14_400)
})
