import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, vi } from 'vitest'
import { colorAt, makeImage, withChunk, withOrientation, withPngOrientation } from '../../../tests/fixtures/image'
import { file } from '../../../tests/fixtures/make'
import { pixelsOf } from '../../../tests/fixtures/read'
import type { InputFile } from '../../core/types'
import { type ImagesOptions, jpgAPdf } from './index'
import { run } from './run'

const jpg = (bytes = makeImage('jpeg'), name = 'foto.jpg') => file(bytes, name, 'image/jpeg')
const png = (name = 'dibujo.png') => file(makeImage('png'), name, 'image/png')

async function convert(files: InputFile[], options: Partial<ImagesOptions> = {}) {
  const progress = vi.fn()
  const all = { ...jpgAPdf.defaults(files), size: 'ajustado', margin: 0, ...options } as ImagesOptions
  return { ...(await run(files, all, { signal: new AbortController().signal, progress })), progress }
}

test.each([1, 2, 3, 4, 5, 6, 7, 8])('una foto con orientación %i sale derecha', async (orientation) => {
  // Lo que se guarda es la foto deformada al revés; aquí basta mirar dónde cae cada esquina guardada.
  const { files } = await convert([jpg(withOrientation(makeImage('jpeg'), orientation))])
  const pixels = await pixelsOf(files[0]!.bytes)
  expect([pixels.width, pixels.height]).toEqual(orientation > 4 ? [30, 60] : [60, 30])
  const corners = { ai: [0.1, 0.1], ad: [0.9, 0.1], bi: [0.1, 0.9], bd: [0.9, 0.9] } as const
  const where = (color: string) => Object.entries(corners).find(([, [x, y]]) => colorAt(pixels, x, y) === color)?.[0]
  // La norma dice a qué lado va la primera fila guardada, y a cuál la primera columna.
  const red = ['ai', 'ad', 'bd', 'bi', 'ai', 'ad', 'bd', 'bi'][orientation - 1]
  const green = ['ad', 'ai', 'bi', 'bd', 'bi', 'bd', 'ad', 'ai'][orientation - 1]
  expect([where('rojo'), where('verde')]).toEqual([red, green])
})

test('la foto se guarda tal cual, sin volver a comprimirla', async () => {
  const bytes = makeImage('jpeg')
  const { files } = await convert([jpg(bytes)])
  expect(Buffer.from(files[0]!.bytes).includes(Buffer.from(bytes))).toBe(true)
})

test('un PNG conserva la transparencia', async () => {
  const { files } = await convert([png()])
  expect(files[0]!.name).toBe('dibujo.pdf')
  const pixels = await pixelsOf(files[0]!.bytes)
  expect(colorAt(pixels, 0.1, 0.1)).toBe('rojo')
  expect(colorAt(pixels, 0.9, 0.9)).toBe('blanco')
  expect(String((await PDFDocument.load(files[0]!.bytes)).context.enumerateIndirectObjects())).toContain('/SMask')
})

test('un PNG también puede venir girado o animado', async () => {
  const turned = await convert([file(withPngOrientation(makeImage('png'), 6), 'x.png', 'image/png')])
  const pixels = await pixelsOf(turned.files[0]!.bytes)
  expect([pixels.width, pixels.height]).toEqual([30, 60])
  expect(colorAt(pixels, 0.9, 0.1)).toBe('rojo')
  const animated = await convert([file(withChunk(makeImage('png'), 'acTL', Uint8Array.of(0, 0, 0, 2, 0, 0, 0, 0)), 'x.png', 'image/png')])
  expect(colorAt(await pixelsOf(animated.files[0]!.bytes), 0.1, 0.1)).toBe('rojo')
})

test('varias imágenes van en un PDF, en su orden, o en uno cada una', async () => {
  const files = [jpg(makeImage('jpeg', 80, 40), 'a.jpg'), jpg(makeImage('jpeg', 40, 80), 'b.jpeg')]
  const together = await convert(files, { order: [files[1]!.id, files[0]!.id] })
  expect(together.files.map(({ name }) => name)).toEqual(['imagenes.pdf'])
  const doc = await PDFDocument.load(together.files[0]!.bytes)
  expect(doc.getPages().map((page) => page.getWidth())).toEqual([30, 60])
  expect(together.progress.mock.calls).toEqual([[1, 2], [2, 2]])
  const apart = await convert(files, { merge: false })
  expect(apart.files.map(({ name }) => name)).toEqual(['a.pdf', 'b.pdf'])
  expect(apart.zipName).toBe('imagenes.zip')
  expect((await PDFDocument.load(apart.files[1]!.bytes)).getPageCount()).toBe(1)
})

test('respeta el papel y el margen', async () => {
  const { files } = await convert([jpg()], { size: 'a4', margin: 40, orientation: 'horizontal' })
  const pixels = await pixelsOf(files[0]!.bytes)
  expect(pixels.width).toBeGreaterThan(pixels.height)
  expect(colorAt(pixels, 0.03, 0.5)).toBe('blanco')
  expect(colorAt(pixels, 0.1, 0.25)).toBe('rojo')
})

test('una imagen que no se puede leer se rechaza', async () => {
  await expect(convert([jpg(), jpg(Uint8Array.of(0xff, 0xd8, 0xff, 0, 0), 'rota.jpg')])).rejects.toMatchObject({
    code: 'no-valido',
    message: 'rota.jpg: Este archivo no es del tipo que necesita la herramienta. Elige otro.',
  })
  await expect(convert([file(makeImage('png').slice(0, 60), 'x.png', 'image/png')])).rejects.toMatchObject({ code: 'no-valido' })
})
