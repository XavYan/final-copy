import AxeBuilder from '@axe-core/playwright'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, type Page, test } from '@playwright/test'
import { colorAt, makeImage, withOrientation } from '../tests/fixtures/image'
import { pixelsOf } from '../tests/fixtures/read'
import { readZip } from '../tests/fixtures/zip'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const jpg = (name: string, bytes = makeImage('jpeg')) => upload(name, bytes, 'image/jpeg')
const png = (name: string) => upload(name, makeImage('png'), 'image/png')
const convert = (page: Page) => page.getByRole('button', { name: 'Convertir y descargar' })
const names = (page: Page) => page.locator('.page-number')
const option = (page: Page, name: string) => page.locator('.tabs label', { hasText: name })

test.beforeEach(({ page }) => page.goto('./#/jpg-a-pdf').then(() => {}))

test('una foto de móvil sale derecha, y así se ve antes de convertirla', async ({ page }) => {
  await choose(page, jpg('foto.jpg', withOrientation(makeImage('jpeg'), 6)))
  const canvas = page.locator('canvas[data-drawn]')
  await expect(canvas).toBeVisible()
  const box = (await canvas.boundingBox())!
  expect(box.height).toBeGreaterThan(box.width)
  await option(page, 'Ajustado').click()
  await option(page, 'Ninguno').click()
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('foto.pdf')
  const pixels = await pixelsOf(bytes)
  expect([pixels.width, pixels.height]).toEqual([30, 60])
  // La esquina que se guardó arriba a la izquierda queda arriba a la derecha.
  expect(colorAt(pixels, 0.9, 0.1)).toBe('rojo')
  expect(colorAt(pixels, 0.1, 0.1)).toBe('azul')
})

test('la vista previa y el resultado coinciden con cómo abre el navegador cada orientación', async ({ page }) => {
  const orientations = [1, 2, 3, 4, 5, 6, 7, 8]
  const photos = orientations.map((n) => withOrientation(makeImage('jpeg'), n))
  await choose(page, ...photos.map((bytes, i) => jpg(`${i + 1}.jpg`, bytes)))
  await option(page, 'Ajustado').click()
  await option(page, 'Ninguno').click()
  const corners = (image: Parameters<typeof colorAt>[0]) =>
    [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].map(([x, y]) => colorAt(image, x!, y!))

  const native: string[][] = []
  const preview: string[][] = []
  for (const [i, bytes] of photos.entries()) {
    const image = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(data)], { type: 'image/jpeg' }))
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      return { data: [...context.getImageData(0, 0, bitmap.width, bitmap.height).data], width: bitmap.width, height: bitmap.height }
    }, [...bytes])
    native.push(corners(image))
    const canvas = page.locator('.sheet').nth(i).locator('canvas[data-drawn]')
    await page.locator('.sheet').nth(i).scrollIntoViewIfNeeded()
    preview.push(corners(await canvas.evaluate((el: HTMLCanvasElement) => {
      const { data, width, height } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height)
      return { data: [...data], width, height }
    })))
  }
  const { bytes } = await runAndDownload(page, convert(page))
  const result: string[][] = []
  for (const n of orientations) result.push(corners(await pixelsOf(bytes, n)))
  expect(preview).toEqual(native)
  expect(result).toEqual(native)
})

test('un PNG transparente conserva la transparencia', async ({ page }) => {
  await choose(page, png('dibujo.png'))
  await option(page, 'Ajustado').click()
  await option(page, 'Ninguno').click()
  const { bytes } = await runAndDownload(page, convert(page))
  const pixels = await pixelsOf(bytes)
  expect(colorAt(pixels, 0.1, 0.1)).toBe('rojo')
  expect(colorAt(pixels, 0.9, 0.9)).toBe('blanco')
})

test('se ordenan, se quitan y se juntan', async ({ page }) => {
  await choose(page, jpg('a.jpg'), png('b.png'), jpg('c.jpg', makeImage('jpeg', 40, 80)))
  await expect(names(page)).toHaveText(['a.jpg', 'b.png', 'c.jpg'])
  await page.getByRole('button', { name: 'Mover antes c.jpg' }).click()
  await page.getByRole('button', { name: 'Quitar a.jpg' }).click()
  await expect(names(page)).toHaveText(['c.jpg', 'b.png'])
  await option(page, 'Ajustado').click()
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('imagenes.pdf')
  expect((await PDFDocument.load(bytes)).getPages().map((one) => one.getWidth())).toEqual([70, 100])
})

test('dos imágenes sin juntar dan un ZIP', async ({ page }) => {
  await choose(page, jpg('a.jpg'), png('b.png'))
  await page.getByLabel('Juntarlas en un solo PDF').uncheck()
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('imagenes.zip')
  expect([...readZip(bytes).keys()]).toEqual(['a.pdf', 'b.pdf'])
})

test('al quitar la última imagen se vuelve al principio sin perder el foco', async ({ page }) => {
  await choose(page, jpg('a.jpg'))
  await page.getByRole('button', { name: 'Quitar a.jpg' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Elegir imágenes' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'JPG a PDF' })).toBeFocused()
})

test('una imagen rota se rechaza y las demás siguen', async ({ page }) => {
  await choose(page, jpg('rota.jpg', Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3)), jpg('buena.jpg'))
  await expect(page.getByText('rota.jpg: Este archivo no es del tipo que necesita la herramienta. Elige otro.')).toBeVisible()
  await expect(names(page)).toHaveText(['buena.jpg'])
})

test('la vista previa sigue los ajustes', async ({ page }) => {
  await choose(page, jpg('a.jpg'))
  const sheet = page.locator('.sheet')
  const shape = async () => {
    const box = (await sheet.boundingBox())!
    return box.width / box.height
  }
  await expect.poll(shape).toBeCloseTo(595 / 842, 1)
  await option(page, 'Horizontal').click()
  await expect.poll(shape).toBeCloseTo(842 / 595, 1)
  await option(page, 'Ajustado').click()
  await option(page, 'Ninguno').click()
  await expect.poll(shape).toBeCloseTo(2, 1)
  await expect(option(page, 'Horizontal')).toHaveCount(0)
})

test('cabe en un móvil y es accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await choose(page, jpg('Una foto con un nombre larguísimo que no cabe debajo.jpg'), png('b.png'), jpg('c.jpg'))
  await expect(page.locator('canvas[data-drawn]').first()).toBeAttached()
  await expect(names(page)).toHaveCount(3)
  await expectFits(page)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
