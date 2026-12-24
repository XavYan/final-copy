import { PDFDocument, PDFHexString, PDFName, PDFRawStream, type PDFRef, StandardFonts } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { canvasCodec } from '../../tests/fixtures/codec'
import { colorAt, jpegSize, makeImage, pixelsOfImage } from '../../tests/fixtures/image'
import { difference, pixelsOf, textOf } from '../../tests/fixtures/read'
import { latin1 } from './bytes'
import { compressPdf, type Level } from './compress'

const quiet = () => {}

/** Los cuatro colores de `makeImage`, en datos sueltos. */
async function samplesOf(width: number, height: number): Promise<number[][]> {
  const { data } = await pixelsOfImage(makeImage('jpeg', width, height))
  return Array.from({ length: width * height }, (_, i) => [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!])
}

/** Un documento con una sola imagen, dibujada al tamaño dado en puntos. */
async function withImage(data: Uint8Array, dict: Record<string, unknown>, shown: [number, number] = [200, 100]) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([shown[0] + 40, shown[1] + 40])
  const ref = doc.context.register(
    PDFRawStream.of(doc.context.obj({ Type: 'XObject', Subtype: 'Image', BitsPerComponent: 8, ColorSpace: 'DeviceRGB', ...dict } as never) as never, data),
  )
  page.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im: ref } }))
  const content = `.9 .8 .1 rg 0 0 500 500 re f q ${shown[0]} 0 0 ${shown[1]} 20 20 cm /Im Do Q`
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(content)))
  return { doc, ref }
}

const streamAt = (doc: PDFDocument, ref: PDFRef) => doc.context.lookup(ref) as PDFRawStream

const imageAt = (doc: PDFDocument, ref: PDFRef) => {
  const stream = streamAt(doc, ref)
  const get = (key: string) => stream.dict.lookup(PDFName.of(key))?.toString()
  return { stream, get, size: [Number(get('Width')), Number(get('Height'))] }
}

test.each<[Level, number, number]>([
  ['baja', 1819, 2573],
  ['recomendada', 1240, 1754],
  ['extrema', 794, 1123],
])('reduce una página escaneada a 300 ppp a la resolución del nivel %s', async (level, width, height) => {
  const { doc, ref } = await withImage(makeImage('jpeg', 2480, 3508), { Filter: 'DCTDecode', Width: 2480, Height: 3508 }, [595.28, 841.89])
  const before = await pixelsOf(await doc.save())
  expect(await compressPdf(doc, level, canvasCodec, quiet)).toEqual({ skipped: 0 })
  const { stream, size } = imageAt(doc, ref)
  expect(size).toEqual([width, height])
  expect(jpegSize(stream.contents)).toEqual([width, height])
  expect(difference(before, await pixelsOf(await doc.save()))).toBeLessThan(0.01)
})

test('no amplía ni deforma', async () => {
  const jpeg = makeImage('jpeg', 400, 300)
  const { doc, ref } = await withImage(jpeg, { Filter: 'DCTDecode', Width: 400, Height: 300 }, [500, 375])
  await compressPdf(doc, 'extrema', canvasCodec, quiet)
  expect(imageAt(doc, ref).size).toEqual([400, 300])
  // Se ve estirada: manda el lado que va más justo.
  const stretched = await withImage(makeImage('jpeg', 1000, 1000), { Filter: 'DCTDecode', Width: 1000, Height: 1000 }, [72, 240])
  await compressPdf(stretched.doc, 'recomendada', canvasCodec, quiet)
  expect(imageAt(stretched.doc, stretched.ref).size).toEqual([500, 500])
})

test('pasa a JPG las imágenes sueltas en RGB, en gris y con paleta, con sus colores', async () => {
  const [width, height] = [800, 400]
  const pixels = await samplesOf(width, height)
  const table = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [136, 136, 136]]
  const nearest = ([r, g, b]: number[]) => (r! > 200 && g! < 99 ? 0 : g! > 200 && r! < 99 ? 1 : b! > 200 && r! < 99 ? 2 : 3)
  const palette = PDFHexString.of(table.flat().map((value) => value.toString(16).padStart(2, '0')).join(''))
  for (const [data, dict] of [
    [pixels.flat(), { ColorSpace: ['CalRGB', { WhitePoint: [0.95, 1, 1.09] }] }],
    [pixels.map(nearest), { ColorSpace: ['Indexed', 'DeviceRGB', 3, palette], Decode: [0, 255] }],
    [pixels.map(([r]) => r!), { ColorSpace: 'DeviceGray', Decode: [0, 1] }],
  ] as const) {
    const { doc, ref } = await withImage(Uint8Array.from(data), { ...dict, Width: width, Height: height } as never)
    const before = await pixelsOf(await doc.save())
    await compressPdf(doc, 'recomendada', canvasCodec, quiet)
    const { get, size, stream } = imageAt(doc, ref)
    expect(size).toEqual([417, 208])
    expect([get('Filter'), get('Decode')]).toEqual(['/DCTDecode', undefined])
    expect(get('ColorSpace')).toContain(String(dict.ColorSpace).startsWith('Cal') ? '/CalRGB' : '/DeviceRGB')
    expect(stream.contents.length).toBeLessThan(20_000)
    expect(difference(before, await pixelsOf(await doc.save()))).toBeLessThan(0.02)
  }
})

test('conserva la transparencia', async () => {
  const { doc, ref } = await withImage(makeImage('jpeg', 800, 400), { Filter: 'DCTDecode', Width: 800, Height: 400 })
  const mask = Uint8Array.from({ length: 80 * 40 }, (_, i) => (i % 80 < 40 ? 255 : 0))
  const soft = doc.context.register(doc.context.flateStream(mask, { Type: 'XObject', Subtype: 'Image', Width: 80, Height: 40, BitsPerComponent: 8, ColorSpace: 'DeviceGray' }))
  streamAt(doc, ref).dict.set(PDFName.of('SMask'), soft)
  const before = await pixelsOf(await doc.save())
  expect(colorAt(before, 0.9, 0.5)).toBe('gris')
  await compressPdf(doc, 'recomendada', canvasCodec, quiet)
  expect(imageAt(doc, ref).size).toEqual([417, 208])
  expect(difference(before, await pixelsOf(await doc.save()))).toBeLessThan(0.02)
})

test.each<Level>(['baja', 'recomendada', 'extrema'])('el color que ocultaba la transparencia no mancha los bordes, en el nivel %s', async (level) => {
  // Rayas finas, naranjas y azules, sobre un fondo transparente con negro debajo.
  const [width, height] = [800, 400]
  const colorOf = (x: number, y: number) => (x % 40 < 5 ? (y < 200 ? [240, 150, 40] : [40, 110, 220]) : undefined)
  const points = Array.from({ length: width * height }, (_, i) => colorOf(i % width, Math.floor(i / width)))
  const { doc, ref } = await withImage(Uint8Array.from(points.flatMap((color) => color ?? [0, 0, 0])), { Width: width, Height: height })
  const mask = Uint8Array.from(points, (color) => (color ? 255 : 0))
  const soft = doc.context.flateStream(mask, { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, BitsPerComponent: 8, ColorSpace: 'DeviceGray' })
  streamAt(doc, ref).dict.set(PDFName.of('SMask'), doc.context.register(soft))
  await compressPdf(doc, level, canvasCodec, quiet)
  const { stream, size, get } = imageAt(doc, ref)
  expect(get('Filter')).toBe('/DCTDecode')
  const { data } = await pixelsOfImage(stream.contents)
  let worst = 0
  for (let y = 0; y < height; y++) {
    // Junto al cambio de color, el propio JPG los mezcla.
    if (Math.abs(y - 200) < 60) continue
    for (let x = 0; x < width; x++) {
      const color = colorOf(x, y)
      if (!color) continue
      const at = (Math.floor((y * size[1]!) / height) * size[0]! + Math.floor((x * size[0]!) / width)) * 4
      worst = Math.max(worst, ...color.map((value, c) => Math.abs(value - data[at + c]!)))
    }
  }
  expect(worst).toBeLessThan(20)
})

test('reduce también una imagen de la que se ve muy poco, sin cambiarle el color', async () => {
  const [width, height] = [2000, 2000]
  const { doc, ref } = await withImage(new Uint8Array(width * height * 3).map((_, i) => (i % 3 === 0 && isSeal(i / 3) ? 200 : 0)), { Width: width, Height: height }, [200, 200])
  function isSeal(i: number) {
    return i % width > 900 && i % width < 940 && i / width > 900 && i / width < 940
  }
  const mask = Uint8Array.from({ length: width * height }, (_, i) => (isSeal(i) ? 255 : 0))
  const soft = doc.context.flateStream(mask, { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, BitsPerComponent: 8, ColorSpace: 'DeviceGray' })
  streamAt(doc, ref).dict.set(PDFName.of('SMask'), doc.context.register(soft))
  const before = await pixelsOf(await doc.save())
  expect(await compressPdf(doc, 'extrema', canvasCodec, quiet)).toEqual({ skipped: 0 })
  const { stream, size } = imageAt(doc, ref)
  expect(size).toEqual([267, 267])
  const { data } = await pixelsOfImage(stream.contents)
  expect(data[(122 * 267 + 122) * 4]).toBeGreaterThan(185)
  expect(difference(before, await pixelsOf(await doc.save()))).toBe(0)
})

test('no toca una imagen si no sabe leer qué parte se ve', async () => {
  for (const [key, dict] of [
    ['Mask', { ImageMask: true, BitsPerComponent: 1 }],
    ['SMask', { BitsPerComponent: 1, ColorSpace: 'DeviceGray' }],
  ] as const) {
    const { doc, ref } = await withImage(makeImage('jpeg', 800, 400), { Filter: 'DCTDecode', Width: 800, Height: 400 })
    const mask = doc.context.flateStream(new Uint8Array(1), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, ...dict })
    streamAt(doc, ref).dict.set(PDFName.of(key), doc.context.register(mask))
    expect(await compressPdf(doc, 'extrema', canvasCodec, quiet)).toEqual({ skipped: 0 })
    expect(imageAt(doc, ref).size).toEqual([800, 400])
  }
})

test('no toca los colores de imprenta, ni cuenta un fallo por ellos', async () => {
  const data = Uint8Array.from({ length: 200 * 100 * 4 }, (_, i) => (i * 7) % 256)
  const { doc, ref } = await withImage(data, { ColorSpace: 'DeviceCMYK', Width: 200, Height: 100 })
  const before = await pixelsOf(await doc.save())
  expect(await compressPdf(doc, 'extrema', canvasCodec, quiet)).toEqual({ skipped: 0 })
  expect(imageAt(doc, ref).size).toEqual([200, 100])
  expect(difference(before, await pixelsOf(await doc.save()))).toBeLessThan(0.01)
})

test('deja como estaba la imagen que no sale más pequeña, y la que falla', async () => {
  const jpeg = await canvasCodec({ kind: 'jpeg', width: 400, height: 200, bytes: makeImage('jpeg', 400, 200) }, 400, 200, 0.3)
  const dict = { Filter: 'DCTDecode', Width: 400, Height: 200 }
  for (const [codec, skipped] of [
    [async () => makeImage('jpeg', 400, 200), 0],
    [async () => Promise.reject(new Error('Out of memory')), 1],
    [async () => new Uint8Array(), 1],
  ] as const) {
    const { doc, ref } = await withImage(jpeg, dict)
    expect(await compressPdf(doc, 'baja', codec, quiet)).toEqual({ skipped })
    expect(imageAt(doc, ref).stream.contents).toEqual(jpeg)
  }
})

test('comprime los contenidos sueltos, borra lo que no se usa y conserva el texto', async () => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 300])
  page.drawText('Hola', { font: await doc.embedFont(StandardFonts.Helvetica) })
  await doc.flush()
  const long = doc.context.stream(`${' '.repeat(5000)}0 0 10 10 re f`)
  const ref = doc.context.register(long)
  page.node.addContentStream(ref)
  const lost = doc.context.register(doc.context.stream('secreto'.repeat(100)))
  const xmp = doc.context.register(doc.context.stream('<x/>'.repeat(200), { Type: 'Metadata', Subtype: 'XML' }))
  doc.catalog.set(PDFName.of('Metadata'), xmp)
  await compressPdf(doc, 'recomendada', canvasCodec, quiet)
  expect(streamAt(doc, ref).contents.length).toBeLessThan(200)
  expect(doc.context.lookup(lost)).toBeUndefined()
  const bytes = await doc.save()
  expect(latin1(bytes)).toContain('<x/><x/>')
  expect(await textOf(bytes)).toEqual(['Hola'])
})
