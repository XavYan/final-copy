import AxeBuilder from '@axe-core/playwright'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { readZip } from '../tests/fixtures/zip'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const numbers = (page: Page) => page.locator('.page-number')
const rotate = (page: Page) => button(page, 'Rotar y descargar')
const anglesOf = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPages().map((page) => page.getRotation().angle)

/** Dos páginas verticales y, en medio, una que se ve horizontal porque ya venía girada. */
async function mixed(): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await makePdf({ pages: 2 }))
  const [turned] = await doc.copyPages(await PDFDocument.load(await makePdf({ pages: 1, rotate: 90 })), [0])
  doc.insertPage(1, turned)
  return doc.save()
}

async function open(page: Page): Promise<void> {
  await page.goto('./#/rotar-pdf')
  await choose(page, upload('informe.pdf', await mixed()))
  await expect(numbers(page)).toHaveText(['1', '2', '3'])
}

test('gira todas y una sola desde su miniatura', async ({ page }) => {
  await open(page)
  await expect(rotate(page)).toBeDisabled()
  await expect(page.getByText('Gira al menos una página.')).toBeVisible()
  await button(page, 'Girar a la derecha').click()
  await expect(numbers(page)).toHaveText(['190°', '290°', '390°'])
  await button(page, 'Girar a la izquierda la página 3').click()
  await button(page, 'Girar a la izquierda la página 3').click()
  await expect(numbers(page)).toHaveText(['190°', '290°', '3270°'])
  const { name, bytes } = await runAndDownload(page, rotate(page))
  expect(name).toBe('informe_rotado.pdf')
  expect(await anglesOf(bytes)).toEqual([90, 180, 270])
})

test('la miniatura gira y sigue dentro de su hueco', async ({ page }) => {
  await open(page)
  const canvas = page.locator('.pages li').first().locator('canvas[data-drawn]')
  const before = (await canvas.boundingBox())!
  await button(page, 'Girar a la derecha la página 1').click()
  await expect.poll(async () => Math.round((await canvas.boundingBox())!.width)).toBe(Math.round(before.height))
  const [inner, outer] = [(await canvas.boundingBox())!, (await page.locator('.thumbnail').first().boundingBox())!]
  expect(inner.x).toBeGreaterThanOrEqual(outer.x - 1)
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 1)
})

test('el filtro cuenta los giros ya hechos, y pulsar dos veces gira las mismas', async ({ page }) => {
  await open(page)
  await button(page, 'Girar a la derecha la página 1').click()
  await page.getByLabel('Solo las horizontales').check()
  await button(page, 'Girar a la derecha').click()
  await button(page, 'Girar a la derecha').click()
  await expect(numbers(page)).toHaveText(['1270°', '2180°', '3'])
  // Una página que se gira aparte entra en el filtro en cuanto se ve así.
  await button(page, 'Girar a la derecha la página 3').click()
  await button(page, 'Girar a la izquierda').click()
  await expect(numbers(page)).toHaveText(['1180°', '290°', '3'])
})

test('filtra por cómo se ven las páginas y se restablece', async ({ page }) => {
  await open(page)
  await page.getByLabel('Solo las horizontales').check()
  await button(page, 'Girar a la izquierda').click()
  await expect(numbers(page)).toHaveText(['1', '2270°', '3'])
  await page.getByLabel('Solo las verticales').check()
  await button(page, 'Girar a la derecha').click()
  await expect(numbers(page)).toHaveText(['190°', '2', '390°'])
  await button(page, 'Restablecer').click()
  await expect(numbers(page)).toHaveText(['1', '2', '3'])
  await expect(rotate(page)).toBeDisabled()
})

test('con varios archivos conserva los giros y descarga un ZIP', async ({ page }) => {
  await open(page)
  await button(page, 'Girar a la derecha la página 1').click()
  await choose(page, upload('b.pdf', await makePdf({ pages: 1 })), upload('c.pdf', await makePdf({ pages: 1 })))
  await button(page, 'Quitar b.pdf').click()
  await button(page, 'Girar a la izquierda la página 1 de c.pdf').click()
  await page.getByLabel('Solo las horizontales').check()
  const { name, bytes } = await runAndDownload(page, rotate(page))
  expect(name).toBe('rotados.zip')
  const zip = readZip(bytes)
  expect([...zip.keys()]).toEqual(['informe_rotado.pdf', 'c_rotado.pdf'])
  expect(await anglesOf(zip.get('informe_rotado.pdf')!)).toEqual([90, 90, 0])
  expect(await anglesOf(zip.get('c_rotado.pdf')!)).toEqual([270])
})

test('dice si no hay páginas de esa forma', async ({ page }) => {
  await page.goto('./#/rotar-pdf')
  await choose(page, upload('a.pdf', await makePdf({ pages: 2 })))
  await page.getByLabel('Solo las horizontales').check()
  await expect(page.getByText('No hay páginas horizontales.')).toBeVisible()
  await expect(button(page, 'Girar a la derecha')).toBeDisabled()
})

test('cabe en un móvil y es accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await choose(page, upload('Un nombre de archivo larguísimo_sin_espacios_para_probar_el_ajuste.pdf', await makePdf({ pages: 2 })))
  await button(page, 'Girar a la derecha').click()
  await expect(page.locator('canvas[data-drawn]').first()).toBeVisible()
  await expectFits(page)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
