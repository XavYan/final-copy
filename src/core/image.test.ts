import { expect, test } from 'vitest'
import { makeImage, withChunk, withOrientation, withPngOrientation } from '../../tests/fixtures/image'
import { plainImage } from './image'

const plain = makeImage('jpeg')
const read = (bytes: Uint8Array, mime = 'image/jpeg') => plainImage({ bytes, mime })
// La librería que los crea añade un bloque con las medidas de impresión.
const png = read(makeImage('png'), 'image/png').bytes

test('separa la orientación de la foto, en los dos órdenes de bytes', () => {
  expect(read(plain)).toEqual({ bytes: plain, orientation: 1 })
  for (let n = 1; n <= 8; n++) {
    expect(read(withOrientation(plain, n))).toEqual({ bytes: plain, orientation: n })
    expect(read(withOrientation(plain, n, true))).toEqual({ bytes: plain, orientation: n })
    expect(read(withPngOrientation(png, n), 'image/png')).toEqual({ bytes: png, orientation: n })
  }
})

test('quita el relleno entre bloques de un JPG y la animación de un PNG', () => {
  expect(read(Uint8Array.from([0xff, 0xd8, 0xff, 0xff, ...plain.subarray(2)])).bytes).toEqual(plain)
  expect(read(withChunk(png, 'acTL', new Uint8Array(8)), 'image/png').bytes).toEqual(png)
})

test('no guarda lo que va detrás de la imagen', () => {
  const tail = withOrientation(plain, 3)
  expect(read(Uint8Array.from([...plain, ...tail])).bytes).toEqual(plain)
  expect(read(Uint8Array.from([0xff, 0xd8, 0, 0, ...plain.subarray(2)])).bytes).toEqual(plain)
})

test('no se fía de datos cortados o absurdos', () => {
  const turned = withOrientation(plain, 6)
  expect(read(withOrientation(plain, 9)).orientation).toBe(1)
  for (let length = 0; length < 60; length++) {
    expect(read(turned.slice(0, length))).toEqual({ bytes: turned.slice(0, length), orientation: 1 })
    read(png.slice(0, length), 'image/png')
  }
})
