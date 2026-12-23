import AxeBuilder from '@axe-core/playwright'
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { expect, type Page, test } from '@playwright/test'
import { colorAt, jpegSize, makeImage, pixelsOfImage } from '../tests/fixtures/image'
import { makePdf } from '../tests/fixtures/make'
import { readZip } from '../tests/fixtures/zip'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const a4: [number, number] = [595.28, 841.89]
const convert = (page: Page) => page.getByRole('button', { name: 'Convertir y descargar' })
const onlyImages = (page: Page) => page.getByLabel('Solo las imágenes que contiene').check()

async function expectSize(bytes: Uint8Array, [width, height]: [number, number]): Promise<void> {
  const [w, h] = jpegSize(bytes)
  expect(Math.abs(w - width)).toBeLessThanOrEqual(2)
  expect(Math.abs(h - height)).toBeLessThanOrEqual(2)
}

test.beforeEach(({ page }) => page.goto('./#/pdf-a-jpg').then(() => {}))

test('una página A4 en calidad normal y alta', async ({ page }) => {
  await choose(page, upload('informe.pdf', await makePdf({ pages: 1, size: a4 })))
  const normal = await runAndDownload(page, convert(page))
  expect(normal.name).toBe('informe_001.jpg')
  await expectSize(normal.bytes, [1240, 1754])
  const image = await pixelsOfImage(normal.bytes)
  expect(colorAt(image, 0.9, 0.9)).toBe('blanco')
  expect(Array.from(image.data).filter((value, i) => i % 4 === 0 && value < 100).length).toBeGreaterThan(500)

  await page.getByRole('button', { name: 'Empezar de nuevo' }).click()
  await choose(page, upload('informe.pdf', await makePdf({ pages: 1, size: a4 })))
  await page.locator('.tabs label', { hasText: 'Alta' }).click()
  const high = await runAndDownload(page, convert(page))
  await expectSize(high.bytes, [2480, 3508])
})

test('varias páginas salen numeradas en un ZIP', async ({ page }) => {
  await choose(page, upload('informe.pdf', await makePdf({ pages: 3 })))
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('informe_jpg.zip')
  expect([...readZip(bytes).keys()]).toEqual(['informe_001.jpg', 'informe_002.jpg', 'informe_003.jpg'])
})

test('una página enorme se reduce y se avisa', async ({ page }) => {
  await choose(page, upload('plano.pdf', await makePdf({ pages: 1, size: [5000, 4000] })))
  const { bytes } = await runAndDownload(page, convert(page))
  const [width, height] = jpegSize(bytes)
  expect(width * height).toBeLessThanOrEqual(16_777_216)
  expect(width * height).toBeGreaterThan(16_600_000)
  expect(width / height).toBeCloseTo(1.25, 2)
  await expect(page.getByText('La página 1 de plano.pdf es muy grande y sale con menos resolución.')).toBeVisible()
})

test('un PDF con contraseña y otro sin ella', async ({ page }) => {
  await choose(page, upload('a.pdf', await makePdf({ pages: 1, userPassword: 'abc' })), upload('b.pdf', await makePdf({ pages: 2 })))
  await page.getByRole('textbox', { name: 'Contraseña' }).fill('abc')
  await page.keyboard.press('Enter')
  await expect(page.locator('.files li')).toHaveCount(2)
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('imagenes.zip')
  expect([...readZip(bytes).keys()]).toEqual(['a_001.jpg', 'b_001.jpg', 'b_002.jpg'])
})

test('extrae cada imagen una sola vez, a su tamaño', async ({ page }) => {
  const doc = await PDFDocument.create()
  const photo = await doc.embedJpg(makeImage('jpeg', 80, 40))
  const drawing = await doc.embedPng(makeImage('png', 60, 100))
  const icon = await doc.embedPng(makeImage('png', 12, 12))
  for (let i = 0; i < 2; i++) {
    const one = doc.addPage([300, 300])
    one.drawImage(photo, { x: 10, y: 10, width: 200, height: 100 })
    if (i === 0) one.drawImage(drawing, { x: 10, y: 150 })
    one.drawImage(icon, { x: 250, y: 250 })
  }
  await choose(page, upload('informe.pdf', await doc.save()))
  await onlyImages(page)
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('informe_jpg.zip')
  const zip = readZip(bytes)
  expect([...zip.keys()]).toEqual(['informe_imagen_001.jpg', 'informe_imagen_002.jpg'])
  const [first, second] = await Promise.all([...zip.values()].map(pixelsOfImage))
  expect([first!.width, first!.height, colorAt(first!, 0.1, 0.1), colorAt(first!, 0.9, 0.1)]).toEqual([80, 40, 'rojo', 'verde'])
  // Lo transparente queda blanco.
  expect([second!.width, second!.height, colorAt(second!, 0.1, 0.1), colorAt(second!, 0.9, 0.9)]).toEqual([60, 100, 'rojo', 'blanco'])
})

test('extrae también los escaneados en blanco y negro', async ({ page }) => {
  const doc = await PDFDocument.create()
  // La mitad izquierda con tinta y la derecha sin ella. Cada fila son 5 bytes para 33 píxeles.
  const data = Uint8Array.from({ length: 5 * 20 }, (_, i) => (i % 5 < 2 ? 0 : 0xff))
  const scan = (more: Record<string, unknown>) =>
    doc.context.register(doc.context.stream(data, { Type: 'XObject', Subtype: 'Image', Width: 33, Height: 20, BitsPerComponent: 1, ...more } as never))
  for (const more of [{ ImageMask: true }, { ColorSpace: 'DeviceGray' }]) {
    const one = doc.addPage([300, 300])
    one.node.setXObject(PDFName.of('Im'), scan(more))
    one.node.addContentStream(doc.context.register(doc.context.stream('q 200 0 0 200 10 10 cm /Im Do Q')))
  }
  await choose(page, upload('escaneado.pdf', await doc.save()))
  await onlyImages(page)
  // Las dos son la misma imagen, guardada de dos formas.
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('escaneado_imagen_001.jpg')
  const image = await pixelsOfImage(bytes)
  expect([image.width, image.height]).toEqual([33, 20])
  expect([image.data[(33 * 10 + 4) * 4]! < 60, image.data[(33 * 10 + 28) * 4]! > 200]).toEqual([true, true])
})

test('una imagen enorme se reduce y se avisa', async ({ page }) => {
  const doc = await PDFDocument.create()
  // 5000 × 5000 píxeles de un bit, todos blancos.
  const huge = doc.context.flateStream(new Uint8Array(625 * 5000).fill(0xff), { Type: 'XObject', Subtype: 'Image', Width: 5000, Height: 5000, BitsPerComponent: 1, ColorSpace: 'DeviceGray' })
  const one = doc.addPage([300, 300])
  one.node.setXObject(PDFName.of('Im'), doc.context.register(huge))
  one.node.addContentStream(doc.context.register(doc.context.stream('q 200 0 0 200 10 10 cm /Im Do Q')))
  await choose(page, upload('plano.pdf', await doc.save()))
  await onlyImages(page)
  const { bytes } = await runAndDownload(page, convert(page))
  expect(jpegSize(bytes)).toEqual([4096, 4096])
  expect(colorAt(await pixelsOfImage(bytes), 0.5, 0.5)).toBe('blanco')
  await expect(page.getByText('Alguna imagen de plano.pdf es muy grande y sale con menos resolución.')).toBeVisible()
})

test('un fondo que se repite también se extrae, y una imagen dañada se avisa', async ({ page }) => {
  const doc = await PDFDocument.create()
  const one = doc.addPage([300, 300])
  const image = await doc.embedJpg(makeImage('jpeg'))
  await image.embed()
  const pattern = doc.context.stream('q 80 0 0 40 0 0 cm /Im Do Q', {
    Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 80, 40], XStep: 80, YStep: 40,
    Resources: { XObject: { Im: image.ref } },
  })
  one.node.Resources()!.set(PDFName.of('Pattern'), doc.context.obj({ P: doc.context.register(pattern) }))
  one.node.addContentStream(doc.context.register(doc.context.stream('/Pattern cs /P scn 0 0 300 300 re f')))
  await choose(page, upload('fondo.pdf', await doc.save()))
  await onlyImages(page)
  const { name, bytes } = await runAndDownload(page, convert(page))
  expect(name).toBe('fondo_imagen_001.jpg')
  expect(jpegSize(bytes)).toEqual([80, 40])

  await page.getByRole('button', { name: 'Empezar de nuevo' }).click()
  const broken = await PDFDocument.create()
  const bad = broken.context.stream('esto no es un JPG', { Type: 'XObject', Subtype: 'Image', Width: 80, Height: 40, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Filter: 'DCTDecode' })
  const only = broken.addPage([300, 300])
  only.node.setXObject(PDFName.of('Im'), broken.context.register(bad))
  only.node.addContentStream(broken.context.register(broken.context.stream('q 200 0 0 100 10 10 cm /Im Do Q')))
  await choose(page, upload('rota.pdf', await broken.save()))
  await onlyImages(page)
  await convert(page).click()
  await expect(page.getByText('Alguna imagen de rota.pdf está dañada y no se ha podido extraer.')).toBeVisible()
})

test('sigue convirtiendo aunque la pestaña esté oculta', async ({ page }) => {
  await choose(page, upload('informe.pdf', await makePdf({ pages: 3 })))
  // En una pestaña oculta el navegador deja de avisar de los refrescos de pantalla.
  await page.evaluate(() => void (window.requestAnimationFrame = () => 0))
  const { bytes } = await runAndDownload(page, convert(page))
  expect(readZip(bytes).size).toBe(3)
})

test('si no hay imágenes lo dice y no descarga nada', async ({ page }) => {
  await choose(page, upload('informe.pdf', await makePdf({ pages: 2 })))
  await onlyImages(page)
  await convert(page).click()
  await expect(page.getByText('No se han encontrado imágenes en este PDF.')).toBeVisible()
  await expect(convert(page)).toBeFocused()
  await expect(page.getByText('informe.pdf')).toBeVisible()
})

test('se puede cancelar', async ({ page }) => {
  await choose(page, upload('largo.pdf', await makePdf({ pages: 200, size: a4 })))
  await page.locator('.tabs label', { hasText: 'Alta' }).click()
  await convert(page).click()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByText('Has cancelado la operación. Tus archivos siguen aquí.')).toBeVisible()
  await expect(convert(page)).toBeEnabled()
})

test('cabe en un móvil y es accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await choose(page, upload('Un nombre de archivo larguísimo_sin_espacios_para_probar_el_ajuste.pdf', await makePdf({ pages: 1 })))
  await expect(page.locator('.files li')).toHaveCount(1)
  await expectFits(page)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
