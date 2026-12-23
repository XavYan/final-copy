import { deflateSync } from 'node:zlib'
import { PDFDocument, PDFRawStream } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { plainData, readStream, undoPredictor } from './streams'

const { context } = await PDFDocument.create()
const settings = (Predictor: number, more = {}) => context.obj({ Predictor, Colors: 1, BitsPerComponent: 8, Columns: 4, ...more })

test('deshace cada forma de restar filas', () => {
  const rows = Uint8Array.of(0, 1, 2, 3, 4, 1, 1, 1, 1, 1, 2, 5, 5, 5, 5, 3, 1, 1, 1, 1, 4, 1, 1, 1, 1)
  expect(Array.from(undoPredictor(rows, settings(15))!)).toEqual([1, 2, 3, 4, 1, 2, 3, 4, 6, 7, 8, 9, 4, 6, 8, 9, 5, 7, 9, 10])
  expect(Array.from(undoPredictor(Uint8Array.of(1, 1, 1, 1, 255, 1, 2, 3), settings(2))!)).toEqual([1, 2, 3, 4, 255, 0, 2, 5])
  expect(Array.from(undoPredictor(Uint8Array.of(9, 8), undefined)!)).toEqual([9, 8])
  expect(undoPredictor(new Uint8Array(4), settings(2, { BitsPerComponent: 1 }))).toBeUndefined()
})

test('distingue un contenido entero, uno sin su control y uno roto', () => {
  const data = new TextEncoder().encode('BT (hola) Tj ET '.repeat(30))
  const packed = deflateSync(data)
  const read = (contents: Uint8Array) => readStream(PDFRawStream.of(context.obj({ Filter: 'FlateDecode' }), contents))
  expect(read(packed)).toMatchObject({ state: 'entero', verified: true, data })
  expect(read(packed.subarray(0, -1)).state).toBe('sinCierre')
  expect(read(packed.subarray(0, -4)).state).toBe('sinCierre')
  expect(read(new Uint8Array())).toMatchObject({ state: 'entero', data: new Uint8Array() })
  const half = read(packed.subarray(0, 18))
  expect(half.state).toBe('roto')
  expect(half.data.length).toBeGreaterThan(5)
  expect(plainData(PDFRawStream.of(context.obj({ Filter: 'DCTDecode' }), packed))).toBeUndefined()
})
