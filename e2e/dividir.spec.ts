import { randomBytes } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { textOf } from '../tests/fixtures/read'
import { readZip } from '../tests/fixtures/zip'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const split = (page: Page) => page.getByRole('button', { name: 'Dividir y descargar' })
const tab = (page: Page, name: string) => page.locator('.tabs label', { hasText: name })
const box = (page: Page, name: string) => page.getByRole('textbox', { name })
const thumb = (page: Page, n: number) => page.getByRole('button', { name: `Página ${n}`, exact: true })

async function open(page: Page, bytes: Uint8Array): Promise<void> {
  await page.goto('./#/dividir-pdf')
  await choose(page, upload('informe.pdf', bytes))
  await expect(page.locator('canvas[data-drawn]').first()).toBeVisible()
}

async function contents(zip: Uint8Array): Promise<Record<string, string[]>> {
  const entries = [...readZip(zip)].map(async ([name, bytes]) => [name, await textOf(bytes)] as const)
  return Object.fromEntries(await Promise.all(entries))
}

test('por rangos a medida', async ({ page }) => {
  await open(page, await makePdf({ pages: 5 }))
  await expect(page.getByText('Escribe al menos un rango.')).toBeVisible()
  await box(page, 'Rangos').fill('1-2,4-7')
  await expect(page.getByText('La página 7 no existe. El documento tiene 5.')).toBeVisible()
  await expect(split(page)).toBeDisabled()
  await box(page, 'Rangos').fill('1-2, 2, 4-5')
  await expect(page.getByText('Saldrán 3 PDF.')).toBeVisible()
  await expect(page.locator('.page-number')).toHaveText(['1PDF 1', '2PDF 1, 2', '3', '4PDF 3', '5PDF 3'])
  const { name, bytes } = await runAndDownload(page, split(page))
  expect(name).toBe('informe_dividido.zip')
  expect(await contents(bytes)).toEqual({
    'informe_1-2.pdf': ['Página 1', 'Página 2'],
    'informe_2.pdf': ['Página 2'],
    'informe_4-5.pdf': ['Página 4', 'Página 5'],
  })
})

test('cada varias páginas', async ({ page }) => {
  await open(page, await makePdf({ pages: 5 }))
  await page.getByLabel('Cada varias páginas').check()
  await box(page, 'Páginas en cada PDF').fill('dos')
  await expect(page.getByText('Escribe un número, como 2.')).toBeVisible()
  await box(page, 'Páginas en cada PDF').fill('2')
  await expect(page.getByText('Saldrán 3 PDF.')).toBeVisible()
  const { bytes } = await runAndDownload(page, split(page))
  expect(Object.keys(await contents(bytes))).toEqual(['informe_1-2.pdf', 'informe_3-4.pdf', 'informe_5.pdf'])
})

test('páginas marcadas, aparte o juntas, y lo elegido no se pierde al cambiar de pestaña', async ({ page }) => {
  await open(page, await makePdf({ pages: 5 }))
  await box(page, 'Rangos').fill('1-3')
  await tab(page, 'Páginas').click()
  await thumb(page, 4).click()
  await thumb(page, 1).click()
  await expect(box(page, 'Páginas que se extraen')).toHaveValue('1,4')
  await expect(page.getByText('Saldrán 2 PDF.')).toBeVisible()
  await box(page, 'Páginas que se extraen').fill('1,4,x')
  await expect(split(page)).toBeDisabled()
  await tab(page, 'Rango').click()
  await expect(box(page, 'Rangos')).toHaveValue('1-3')
  await expect(page.getByText('Saldrá 1 PDF.')).toBeVisible()
  await tab(page, 'Páginas').click()
  await expect(thumb(page, 4)).toHaveAttribute('aria-pressed', 'true')
  await expect(box(page, 'Páginas que se extraen')).toHaveValue('1,4')
  await expect(split(page)).toBeEnabled()
  await page.getByLabel('Juntarlo todo en un solo PDF').check()
  await expect(page.getByText('Saldrá 1 PDF.')).toBeVisible()
  const { name, bytes } = await runAndDownload(page, split(page))
  expect(name).toBe('informe_dividido.pdf')
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 4'])
})

test('por tamaño máximo', async ({ page }) => {
  const doc = await PDFDocument.load(await makePdf({ pages: 4 }))
  // Cada página lleva dentro 40 kB que no se pueden comprimir.
  for (const one of doc.getPages()) one.node.addContentStream(doc.context.register(doc.context.stream(`%${randomBytes(20_000).toString('hex')}\n`)))
  await open(page, await doc.save({ useObjectStreams: false }))
  await tab(page, 'Tamaño').click()
  await expect(page.getByText('Al terminar sabrás cuántos PDF salen.')).toBeVisible()
  await box(page, 'Tamaño máximo').fill('9')
  await expect(page.getByText('El documento ya ocupa menos de ese tamaño.')).toBeVisible()
  await box(page, 'Tamaño máximo').fill('0,1')
  const { bytes } = await runAndDownload(page, split(page))
  const files = [...readZip(bytes).values()]
  expect(files.length).toBeGreaterThan(1)
  expect(files.every((file) => file.length <= 100_000)).toBe(true)
  expect(Object.values(await contents(bytes)).flat()).toEqual([1, 2, 3, 4].map((n) => `Página ${n}`))
})

test('cambiar de archivo empieza de cero', async ({ page }) => {
  await open(page, await makePdf({ pages: 5 }))
  await box(page, 'Rangos').fill('4-5')
  await choose(page, upload('otro.pdf', await makePdf({ pages: 2 })))
  await expect(page.getByText('otro.pdf')).toBeVisible()
  await expect(box(page, 'Rangos')).toHaveValue('')
  await expect(split(page)).toBeDisabled()
})

test('se maneja con teclado, cabe en un móvil y es accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, await makePdf({ pages: 5 }))
  await box(page, 'Rangos').fill('1-2,9')
  for (const name of ['Rango', 'Páginas', 'Tamaño']) {
    await expect(tab(page, name).locator('input')).toBeChecked()
    await expectFits(page)
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
    // Desde la última, unos navegadores vuelven a la primera y otros se quedan.
    if (name === 'Tamaño') break
    await tab(page, name).locator('input').focus()
    await page.keyboard.press('ArrowRight')
  }
})

test('los archivos que no caben en la siguiente herramienta no se pierden', async ({ page }) => {
  await open(page, await makePdf({ pages: 3 }))
  await page.getByLabel('Cada varias páginas').check()
  await box(page, 'Páginas en cada PDF').fill('1')
  await runAndDownload(page, split(page))
  await page.getByRole('button', { name: 'Seguir con otra herramienta' }).click()
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('¿Qué quieres hacer con estos 3 archivos?')
  await page.getByRole('link', { name: 'Rotar PDF' }).click()
  await expect(page.getByRole('button', { name: /^Quitar informe_/ })).toHaveCount(3)
  await page.getByRole('link', { name: 'Volver a las herramientas' }).click()
  await page.getByRole('link', { name: 'Dividir PDF' }).click()
  await expect(page.getByText('Se ha abierto informe_1.pdf.')).toBeVisible()
  await expect(page.getByText('Los demás siguen esperando en la portada.')).toBeVisible()
  await box(page, 'Rangos').fill('1')
  await runAndDownload(page, split(page))
  // El resultado va primero, y los que esperaban siguen ahí.
  await page.getByRole('button', { name: 'Seguir con otra herramienta' }).click()
  await expect(title).toHaveText('¿Qué quieres hacer con estos 3 archivos?')
  // Usado sin seguir, solo queda lo que falta.
  await page.getByRole('link', { name: 'Dividir PDF' }).click()
  await box(page, 'Rangos').fill('1')
  await runAndDownload(page, split(page))
  await page.getByRole('link', { name: 'Volver a las herramientas' }).click()
  await expect(title).toHaveText('¿Qué quieres hacer con estos 2 archivos?')
})

test('si uno no se puede abrir, se abre el siguiente', async ({ page }) => {
  await page.goto('./#/dividir-pdf')
  await expect(page.getByRole('button', { name: 'Elegir un PDF' })).toBeVisible()
  const bytes = [...(await makePdf({ pages: 2 }))]
  // Con el botón solo se puede elegir uno, pero arrastrando pueden llegar varios.
  await page.evaluate((list) => {
    const data = new DataTransfer()
    data.items.add(new File(['hola'], 'malo.pdf'))
    for (const name of ['bueno.pdf', 'otro.pdf']) data.items.add(new File([Uint8Array.from(list)], name))
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
  }, bytes)
  await expect(page.getByText(/^malo.pdf: /)).toBeVisible()
  await expect(page.getByText('Esta herramienta trabaja con un solo archivo. Se ha abierto bueno.pdf.')).toBeVisible()
})

test('si falta un trozo de la web, pide recargar la página y el aviso no se va', async ({ page }) => {
  await page.route('**/assets/Options-*.js', (route) => route.fulfill({ status: 404 }))
  await page.goto('./#/dividir-pdf')
  const notice = page.getByRole('alert')
  await expect(notice).toContainText('Recarga la página.')
  await expect(page.getByRole('button', { name: 'Elegir un PDF' })).toBeDisabled()
})

test('el aviso de recargar tampoco se va al traer un archivo', async ({ page }) => {
  await open(page, await makePdf({ pages: 2 }))
  await box(page, 'Rangos').fill('1')
  await runAndDownload(page, split(page))
  await page.route('**/assets/*.js', (route) => route.fulfill({ status: 404 }))
  await page.getByRole('button', { name: 'Seguir con otra herramienta' }).click()
  await page.getByRole('link', { name: 'Unir PDF' }).click()
  await expect(page.locator('.opening')).toBeEmpty()
  await expect(page.getByRole('alert')).toContainText('Recarga la página.')
  await expect(page.getByRole('button', { name: 'Unir y descargar' })).toHaveCount(0)
})
