import { deflateSync } from 'node:zlib'
import { PDFDocument, PDFHexString, PDFRawStream, PDFString } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { colorAt, jpegSize, makeImage, pixelsOfImage, withOrientation } from '../../tests/fixtures/image'
import { readImage } from './imageData'

const { context } = await PDFDocument.create()

const image = (data: Uint8Array, dict: Record<string, unknown> = {}): PDFRawStream =>
  PDFRawStream.of(context.obj({ Subtype: 'Image', Width: 2, Height: 2, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', ...dict } as never) as never, data)

const pixels = (stream: PDFRawStream) => {
  const read = readImage(stream)
  return read?.kind === 'pixels' ? Array.from(read.rgba) : read
}

const rgb = Uint8Array.of(255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 20, 30)
const colors = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 10, 20, 30, 255]

test('lee los píxeles en RGB, en gris y con paleta', () => {
  expect(pixels(image(rgb))).toEqual(colors)
  expect(pixels(image(deflateSync(rgb), { Filter: 'FlateDecode' }))).toEqual(colors)
  const gray = Uint8Array.of(0, 100, 200, 255)
  expect(pixels(image(gray, { ColorSpace: 'DeviceGray' }))).toEqual([0, 0, 0, 255, 100, 100, 100, 255, 200, 200, 200, 255, 255, 255, 255, 255])
  const table = PDFHexString.of('ff000000ff000000ff0a141e')
  expect(pixels(image(Uint8Array.of(0, 1, 2, 9), { ColorSpace: ['Indexed', 'DeviceRGB', 3, table] }))).toEqual(colors)
  const tableStream = context.register(context.flateStream(rgb))
  expect(pixels(image(Uint8Array.of(0, 1, 2, 3), { ColorSpace: ['Indexed', ['CalRGB', {}], 3, tableStream] }))).toEqual(colors)
})

test('deshace la resta entre filas de los PNG', () => {
  // La primera fila, restada con el píxel de la izquierda. La segunda, con la de arriba.
  const rows = Uint8Array.of(1, 255, 0, 0, 1, 255, 0, 2, 1, 0, 255, 10, 21, 30)
  const settings = { Predictor: 15, Colors: 3, BitsPerComponent: 8, Columns: 2 }
  expect(pixels(image(deflateSync(rows), { Filter: 'FlateDecode', DecodeParms: settings }))).toEqual(colors)
})

test('de un perfil de color se fía de lo que dice el propio perfil', () => {
  const profile = (kind: string, count: number) => {
    const data = new Uint8Array(128)
    data.set(Buffer.from(kind), 16)
    return context.register(context.flateStream(data, { N: count }))
  }
  expect(pixels(image(rgb, { ColorSpace: ['ICCBased', profile('RGB ', 3)] }))).toEqual(colors)
  expect(readImage(image(rgb, { ColorSpace: ['ICCBased', profile('Lab ', 3)] }))).toBeNull()
})

test('de un JPG da el archivo, sin los datos de la foto ni el perfil de color', async () => {
  const plain = makeImage('jpeg')
  const profile = Uint8Array.of(0xff, 0xe2, 0, 6, 1, 2, 3, 4)
  const photo = withOrientation(Uint8Array.from([...plain.subarray(0, 2), ...profile, ...plain.subarray(2)]), 6)
  const read = readImage(image(photo, { Filter: 'DCTDecode', Width: 80, Height: 40 }))
  if (read?.kind !== 'jpeg') throw new Error('No es un JPG')
  expect([read.width, read.height]).toEqual([80, 40])
  expect(jpegSize(read.bytes)).toEqual([80, 40])
  expect(Buffer.from(read.bytes).includes('Exif')).toBe(false)
  expect(Buffer.from(read.bytes).includes(Buffer.from(profile))).toBe(false)
  expect(colorAt(await pixelsOfImage(read.bytes), 0.1, 0.1)).toBe('rojo')
  // También dentro de otra compresión.
  const twice = image(deflateSync(plain), { Filter: ['FlateDecode', 'DCTDecode'], Width: 80, Height: 40 })
  expect(readImage(twice)?.kind).toBe('jpeg')
})

test('no toca lo que no sabría guardar igual', () => {
  const jpeg = makeImage('jpeg')
  const photo = { Filter: 'DCTDecode', Width: 80, Height: 40 }
  const matte = context.register(context.stream(new Uint8Array(4), { Matte: [0, 0, 0] }))
  for (const [data, dict] of [
    [new Uint8Array(16), { ColorSpace: 'DeviceCMYK' }],
    [rgb, { ColorSpace: ['Separation', 'Oro', 'DeviceRGB', {}] }],
    [rgb, { Filter: 'JPXDecode' }],
    [rgb, { Filter: 'JBIG2Decode' }],
    [rgb, { Filter: 'CCITTFaxDecode' }],
    [new Uint8Array(2), { ImageMask: true, BitsPerComponent: 1 }],
    [new Uint8Array(2), { ColorSpace: 'DeviceGray', BitsPerComponent: 1 }],
    [new Uint8Array(24), { BitsPerComponent: 16 }],
    [rgb.subarray(0, 4), { ColorSpace: ['Indexed', 'DeviceRGB', 1, PDFString.of('abc\\\r\ndef')] }],
    [rgb, { Decode: [1, 0, 1, 0, 1, 0] }],
    [rgb, { Mask: [0, 0, 0, 0, 0, 0] }],
    [rgb, { SMask: matte }],
    [rgb.subarray(0, 11), {}],
    [deflateSync(rgb).subarray(0, 10), { Filter: 'FlateDecode' }],
    [jpeg, { ...photo, ColorSpace: 'DeviceCMYK' }],
    [jpeg, { ...photo, ColorSpace: 'DeviceGray' }],
    [jpeg, { ...photo, Width: 40 }],
    [jpeg, { ...photo, DecodeParms: { ColorTransform: 0 } }],
    [jpeg.subarray(0, 100), photo],
    [rgb, photo],
  ] as const) {
    expect(readImage(image(data as Uint8Array, dict)), JSON.stringify(dict)).toBeNull()
  }
  expect(readImage(image(rgb, { Decode: [0, 1, 0, 1, 0, 1] }))).not.toBeNull()
})
