import { degrees, PDFDocument, PDFName, PDFRawStream, rgb } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { colorAt, makeImage, withOrientation } from '../../../tests/fixtures/image'
import { file, makePdf } from '../../../tests/fixtures/make'
import { difference, pixelsOf, placeOf, textOf } from '../../../tests/fixtures/read'
import type { InputFile } from '../../core/types'
import { marcaDeAgua } from './index'
import type { WatermarkOptions } from './layout'
import { run } from './run'

const picture = (bytes: Uint8Array, mime = 'image/jpeg', imageSize: [number, number] = [80, 40]): InputFile => ({ ...file(bytes, 'logo.jpg', mime), imageSize })
const photo = picture(makeImage('jpeg'))

async function mark(bytes: Uint8Array, options: Partial<WatermarkOptions> = {}, pages = [1]) {
  const input = { ...file(bytes, 'informe.pdf'), pageCount: pages.length }
  const all: WatermarkOptions = { ...marcaDeAgua.defaults([input]), pages, ...options }
  const result = await run([input], all, { signal: new AbortController().signal, progress() {} })
  expect(result.files[0]!.name).toBe('informe_marca.pdf')
  return { bytes: result.files[0]!.bytes, warnings: result.warnings }
}

async function blank(rotate = 0, size: [number, number] = [300, 400]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.addPage(size).setRotation(degrees(rotate))
  return doc.save()
}

test('pone el texto solo en las páginas elegidas', async () => {
  const { bytes, warnings } = await mark(await makePdf({ pages: 3 }), { text: 'COPIA' }, [1, 3])
  expect(warnings).toEqual([])
  expect(await textOf(bytes)).toEqual(['Página 1COPIA', 'Página 2', 'Página 3COPIA'])
})

test('el texto va girado, centrado y derecho aunque la página esté girada', async () => {
  for (const rotate of [0, 90, 180, 270]) {
    for (const turn of [0, 45, 90, 270] as const) {
      const { bytes } = await mark(await blank(rotate), { text: 'HOLA', size: 20, turn })
      const [place] = await placeOf(bytes, 1, 'HOLA')
      expect(((place!.turn + 360) % 360)).toBe(turn)
      const [width, height] = rotate % 180 === 0 ? [300, 400] : [400, 300]
      // Desde el centro: medio texto hacia atrás, y media mayúscula hacia abajo.
      const angle = (turn * Math.PI) / 180
      const [back, down] = [27.23, 7.2]
      expect(Math.abs(place!.x - (width! / 2 - back * Math.cos(angle) + down * Math.sin(angle)))).toBeLessThan(1)
      expect(Math.abs(place!.y - (height! / 2 - back * Math.sin(angle) - down * Math.cos(angle)))).toBeLessThan(1)
    }
  }
})

test('respeta el margen con parejas de letras como «AV»', async () => {
  const { bytes } = await mark(await blank(), { text: 'AVATAR', size: 20, turn: 0, position: 'centro-derecha' })
  const [place] = await placeOf(bytes, 1, 'AVATAR')
  expect(place!.x).toBeCloseTo(300 - 28 - 80, 0)
})

test('una página que está en dos sitios lleva una sola marca', async () => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 400])
  doc.catalog.Pages().set(PDFName.of('Kids'), doc.context.obj([page.ref, page.ref]))
  doc.catalog.Pages().set(PDFName.of('Count'), doc.context.obj(2))
  const { bytes } = await mark(await doc.save({ addDefaultPage: false }), { text: 'COPIA' }, [1, 2])
  expect(await textOf(bytes)).toEqual(['COPIA', 'COPIA'])
})

test('la transparencia deja ver lo de debajo', async () => {
  const at = async (opacity: WatermarkOptions['opacity']) => {
    const { bytes } = await mark(await blank(), { text: 'I', letter: 'helvetica', size: 300, turn: 0, color: '#000000', opacity })
    const { data, width, height } = await pixelsOf(bytes)
    return data[(Math.floor(height / 2) * width + Math.floor(width / 2)) * 4]
  }
  expect(await at(1)).toBe(0)
  expect(await at(0.75)).toBeCloseTo(64, -1)
  expect(await at(0.25)).toBeCloseTo(191, -1)
})

test('debajo, el contenido queda por delante', async () => {
  const doc = await PDFDocument.create()
  doc.addPage([300, 400]).drawRectangle({ x: 0, y: 0, width: 150, height: 400, color: rgb(0.5, 0.5, 0.5) })
  const original = await doc.save()
  const options = { kind: 'imagen', image: photo, width: 100, turn: 0, opacity: 1 } as const
  const under = await pixelsOf((await mark(original, { ...options, layer: 'debajo' })).bytes)
  const over = await pixelsOf((await mark(original, options)).bytes)
  expect([colorAt(over, 0.05, 0.35), colorAt(over, 0.95, 0.35)]).toEqual(['rojo', 'verde'])
  expect([colorAt(under, 0.05, 0.35), colorAt(under, 0.95, 0.35)]).toEqual(['gris', 'verde'])
})

test('una foto de móvil sale derecha, con el ancho pedido y una sola copia', async () => {
  const sideways = picture(withOrientation(makeImage('jpeg'), 6), 'image/jpeg', [40, 80])
  const doc = await PDFDocument.load(await makePdf({ pages: 3, size: [300, 400] }))
  const { bytes } = await mark(await doc.save(), { kind: 'imagen', image: sideways, width: 50, turn: 0, opacity: 1, mosaic: true }, [1, 2, 3])
  const pixels = await pixelsOf(bytes, 2)
  // Mide 150 × 300 en el centro. Lo que se guardó arriba a la izquierda queda arriba a la derecha.
  expect([colorAt(pixels, 0.7, 0.16), colorAt(pixels, 0.3, 0.16), colorAt(pixels, 0.7, 0.84)]).toEqual(['rojo', 'azul', 'verde'])
  expect(colorAt(pixels, 0.24, 0.5)).toBe('blanco')
  const images = (await PDFDocument.load(bytes)).context
    .enumerateIndirectObjects()
    .filter(([, object]) => object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))
  expect(images).toHaveLength(1)
  expect(Buffer.from(bytes).includes('Exif')).toBe(false)
})

test('conserva la transparencia propia de un PNG', async () => {
  const image = picture(makeImage('png'), 'image/png')
  const { bytes } = await mark(await blank(), { kind: 'imagen', image, width: 100, turn: 0, opacity: 1 })
  const pixels = await pixelsOf(bytes)
  expect([colorAt(pixels, 0.05, 0.35), colorAt(pixels, 0.95, 0.6)]).toEqual(['rojo', 'blanco'])
})

test('no cambia lo que ya tenía la página', async () => {
  const original = await makePdf({ pages: 1 })
  const { bytes } = await mark(original, { text: '.', size: 6, position: 'abajo-derecha' })
  expect(difference(await pixelsOf(original), await pixelsOf(bytes))).toBeLessThan(0.0001)
})

test('una imagen rota da un error que la nombra', async () => {
  await expect(mark(await blank(), { kind: 'imagen', image: picture(new Uint8Array([0xff, 0xd8, 0xff])) })).rejects.toMatchObject({
    code: 'no-valido',
    fileName: 'logo.jpg',
  })
})

test('dice qué falta', () => {
  const problem = (options: Partial<WatermarkOptions>) => marcaDeAgua.validate({ ...marcaDeAgua.defaults([]), pages: [1], ...options }, [])
  expect(problem({})).toBeNull()
  expect(problem({ text: ' ' })).toBe('Escribe el texto de la marca.')
  expect(problem({ text: '→' })).toBe('La letra no tiene este carácter: →.')
  expect(problem({ size: Number.NaN })).toBe('Corrige el tamaño de la letra.')
  expect(problem({ kind: 'imagen' })).toBe('Elige una imagen JPG o PNG.')
  // Lo mal escrito en la otra pestaña no cuenta.
  expect(problem({ kind: 'imagen', image: photo, text: '', size: Number.NaN })).toBeNull()
  expect(problem({ kind: 'imagen', image: photo, width: Number.NaN })).toBe('Corrige el ancho de la imagen.')
  expect(problem({ pages: [] })).toBe('Elige al menos una página.')
  expect(problem({ pagesError: 'x' })).toBe('Corrige las páginas escritas.')
})
