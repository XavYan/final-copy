import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { colorAt, makeImage, withOrientation } from '../tests/fixtures/image'
import { makePdf } from '../tests/fixtures/make'
import { pixelsOf, textOf } from '../tests/fixtures/read'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const action = (page: Page) => page.getByRole('button', { name: 'Poner la marca y descargar' })
const segment = (page: Page, name: string) => page.locator('.tabs label', { hasText: name })
const pickImage = async (page: Page, name: string, bytes: Uint8Array | string) =>
  page.locator('.image-field input').setInputFiles([upload(name, bytes, 'image/jpeg')])

test.beforeEach(async ({ page }) => {
  await page.goto('./#/marca-de-agua')
  await choose(page, upload('informe.pdf', await makePdf({ pages: 3 })))
})

test('texto en mosaico y solo en algunas páginas', async ({ page }) => {
  const marks = page.locator('.overlay text')
  await expect(marks).toHaveText(['BORRADOR', 'BORRADOR', 'BORRADOR'])
  await page.getByRole('textbox', { name: 'Texto' }).fill('Copia n.º 1')
  await page.getByRole('textbox', { name: 'Tamaño de la letra' }).fill('20')
  await page.getByRole('textbox', { name: 'Páginas con marca' }).fill('2')
  await expect(marks).toHaveCount(1)
  await page.getByLabel(/Mosaico/).check()
  await expect(page.getByRole('radio', { name: 'En el centro' })).toHaveCount(0)
  await expect.poll(() => marks.count()).toBeGreaterThan(4)
  const count = await marks.count()
  await segment(page, 'Debajo').click()
  await expect(page.getByText('En páginas escaneadas o con fondo, la marca puede quedar tapada.')).toBeVisible()

  const { name, bytes } = await runAndDownload(page, action(page))
  expect(name).toBe('informe_marca.pdf')
  const texts = await textOf(bytes)
  expect([texts[0], texts[2]]).toEqual(['Página 1', 'Página 3'])
  // PDF.js no cuenta las copias que empiezan fuera de la página.
  const written = texts[1]!.split('Copia n.º 1').length - 1
  expect(written).toBeGreaterThan(1)
  expect(written).toBeLessThanOrEqual(count)
})

test('una foto de móvil sale derecha, como en la vista previa', async ({ page }) => {
  await segment(page, 'Imagen').click()
  await expect(page.getByText('Elige una imagen JPG o PNG.')).toBeVisible()
  await pickImage(page, 'rota.jpg', 'hola')
  await expect(page.locator('.image-field [role=alert]')).toHaveText('rota.jpg: Este archivo no es del tipo que necesita la herramienta. Elige otro.')
  await expect(action(page)).toBeDisabled()

  await pickImage(page, 'foto.jpg', withOrientation(makeImage('jpeg'), 6))
  await expect(page.getByText('foto.jpg')).toBeVisible()
  await expect(page.locator('.image-field [role=alert]')).toHaveText('')
  await segment(page, 'Nada').click()
  await page.getByRole('radio', { name: '0°', exact: true }).check()
  await page.getByRole('textbox', { name: 'Ancho, en % de la página' }).fill('50')
  const image = page.locator('.overlay image').first()
  await expect(image).toHaveAttribute('width', '150')
  await expect(image).toHaveAttribute('height', '300')
  await expectFits(page)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  const { bytes } = await runAndDownload(page, action(page))
  const pixels = await pixelsOf(bytes)
  expect([colorAt(pixels, 0.7, 0.16), colorAt(pixels, 0.3, 0.16), colorAt(pixels, 0.7, 0.84)]).toEqual(['rojo', 'azul', 'verde'])
})
