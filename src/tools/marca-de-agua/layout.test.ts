import { expect, test } from 'vitest'
import { placeMarks } from './layout'

const page: [number, number] = [600, 800]
const mark: [number, number] = [200, 100]

test.each([
  ['centro-centro', 45, [300, 400]],
  ['arriba-izquierda', 0, [128, 722]],
  ['arriba-izquierda', 90, [78, 672]],
  ['abajo-derecha', 180, [472, 78]],
  ['abajo-centro', 270, [300, 128]],
  ['centro-derecha', 0, [472, 400]],
] as const)('%s, con giro de %i', (position, turn, [x, y]) => {
  const [place, ...rest] = placeMarks(page, mark, { position, turn, mosaic: false })
  expect(rest).toEqual([])
  expect(place![0]).toBeCloseTo(x)
  expect(place![1]).toBeCloseTo(y)
})

test('el mosaico parte del centro, no se monta y llega a las cuatro esquinas', () => {
  for (const turn of [0, 45, 90] as const) {
    const places = placeMarks(page, mark, { position: 'arriba-izquierda', turn, mosaic: true })
    expect(places).toContainEqual([300, 400])
    const box = turn === 0 ? [200, 100] : turn === 90 ? [100, 200] : [212.2, 212.2]
    const near = (x: number, y: number, [w, h] = [(box[0]! + 61) / 2, (box[1]! + 61) / 2]) =>
      places.filter((place) => Math.abs(place[0] - x) <= w! && Math.abs(place[1] - y) <= h!)
    for (const [x, y] of [[0, 0], [600, 0], [0, 800], [600, 800]] as const) expect(near(x, y).length).toBeGreaterThan(0)
    for (const [x, y] of places) expect(near(x, y, [box[0]! + 59, box[1]! + 59])).toHaveLength(1)
  }
  expect(placeMarks(page, [2000, 2000], { position: 'centro-centro', turn: 0, mosaic: true })).toEqual([[300, 400]])
})
