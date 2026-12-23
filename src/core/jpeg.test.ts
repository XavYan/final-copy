import { expect, test } from 'vitest'
import { makeImage, withOrientation } from '../../tests/fixtures/image'
import { jpegOrientation } from './jpeg'

const plain = makeImage('jpeg')

test('lee la orientación de la foto, en los dos órdenes de bytes', () => {
  expect(jpegOrientation(plain)).toBe(1)
  for (let n = 1; n <= 8; n++) {
    expect(jpegOrientation(withOrientation(plain, n))).toBe(n)
    expect(jpegOrientation(withOrientation(plain, n, true))).toBe(n)
  }
})

test('no se fía de datos cortados o absurdos', () => {
  const turned = withOrientation(plain, 6)
  expect(jpegOrientation(withOrientation(plain, 9))).toBe(1)
  for (let length = 0; length < 30; length++) expect(jpegOrientation(turned.slice(0, length))).toBe(1)
})
