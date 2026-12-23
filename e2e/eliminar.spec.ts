import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { textOf } from '../tests/fixtures/read'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const box = (page: Page) => page.getByRole('textbox', { name: 'Páginas que se eliminan' })
const thumb = (page: Page, n: number) => page.getByRole('button', { name: `Página ${n}`, exact: true })
const remove = (page: Page) => page.getByRole('button', { name: 'Eliminar y descargar' })
const marked = (page: Page) => page.locator('.page[aria-pressed=true]')

async function open(page: Page, pages: number, more = {}): Promise<void> {
  await page.goto('./#/eliminar-paginas')
  await choose(page, upload('informe.pdf', await makePdf({ pages, ...more })))
  await expect(thumb(page, 1)).toBeVisible()
}

test('se marcan páginas con clic, con Mayúsculas y escribiendo, y todo coincide', async ({ page }) => {
  await open(page, 10)
  await expect(remove(page)).toBeDisabled()
  await expect(page.getByText('Marca las páginas que quieres eliminar.')).toBeVisible()
  await thumb(page, 1).click()
  await expect(box(page)).toHaveValue('1')
  await thumb(page, 5).click()
  await thumb(page, 8).click({ modifiers: ['Shift'] })
  await expect(box(page)).toHaveValue('1,5-8')
  await expect(marked(page)).toHaveCount(5)

  await box(page).fill('2-3, 10')
  await expect(marked(page)).toHaveCount(3)
  await expect(thumb(page, 10)).toHaveAttribute('aria-pressed', 'true')
  // Lo escrito no se reescribe mientras se teclea.
  await expect(box(page)).toHaveValue('2-3, 10')
  await thumb(page, 2).click()
  await expect(box(page)).toHaveValue('3,10')

  const { name, bytes } = await runAndDownload(page, remove(page))
  expect(name).toBe('informe_sin-paginas.pdf')
  expect(await textOf(bytes)).toEqual([1, 2, 4, 5, 6, 7, 8, 9].map((n) => `Página ${n}`))
})

test('explica lo que está mal escrito y no deja continuar', async ({ page }) => {
  await open(page, 3)
  await box(page).fill('2-')
  await expect(page.getByText('Escribe páginas como 1,5-8.')).toBeVisible()
  await expect(remove(page)).toBeDisabled()
  await box(page).fill('7')
  await expect(page.getByText('La página 7 no existe. El documento tiene 3.')).toBeVisible()
  await box(page).fill('1-3')
  await expect(page.getByText('Deja al menos una página.')).toBeVisible()
  await expect(remove(page)).toBeDisabled()
  await box(page).fill('')
  await expect(marked(page)).toHaveCount(0)
})

test('dibuja las páginas, también las de un PDF con contraseña', async ({ page }) => {
  await page.goto('./#/eliminar-paginas')
  await choose(page, upload('p.pdf', await makePdf({ pages: 2, size: [400, 300], userPassword: 'abc' })))
  await page.getByRole('textbox', { name: 'Contraseña' }).fill('abc')
  await page.keyboard.press('Enter')
  const canvas = page.locator('canvas[data-drawn]')
  await expect(canvas).toHaveCount(2)
  const { ratio, dark } = await canvas.first().evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height)
    let count = 0
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 100) count++
    return { ratio: el.width / el.height, dark: count }
  })
  expect(ratio).toBeCloseTo(4 / 3, 1)
  expect(dark).toBeGreaterThan(20)
})

test('las miniaturas caben en su hueco, también en pantallas muy nítidas', async ({ page }) => {
  await open(page, 2)
  await expect(page.locator('canvas[data-drawn]')).toHaveCount(2)
  const [inner, outer] = await page.locator('.thumbnail').first().evaluate((box) => {
    return [box.querySelector('canvas')!, box].map((el) => el.getBoundingClientRect().toJSON())
  })
  expect(outer.height).toBeCloseTo(outer.width, 0)
  expect(inner.height).toBeCloseTo(outer.height, 0)
  expect(inner.width).toBeCloseTo(outer.width * 0.75, 0)
})

test('con 300 páginas solo dibuja las cercanas a la pantalla', async ({ page, isMobile }) => {
  await open(page, 300)
  const canvases = page.locator('canvas')
  await expect(page.locator('canvas[data-drawn]').first()).toBeAttached()
  expect(await canvases.count()).toBeLessThanOrEqual(40)
  await thumb(page, 300).scrollIntoViewIfNeeded()
  await expect(thumb(page, 300).locator('canvas[data-drawn]')).toBeVisible()
  await expect(thumb(page, 1).locator('canvas')).toHaveCount(0)
  // En el ordenador, los ajustes acompañan al bajar.
  if (!isMobile) await expect(box(page)).toBeInViewport()
  expect(await canvases.count()).toBeLessThanOrEqual(40)
})

test('cambiar de archivo empieza de cero', async ({ page }) => {
  await open(page, 3)
  await thumb(page, 2).click()
  await choose(page, upload('otro.pdf', await makePdf({ pages: 2 })))
  await expect(page.getByText('otro.pdf')).toBeVisible()
  await expect(page.locator('.page')).toHaveCount(2)
  await expect(marked(page)).toHaveCount(0)
  await expect(page.locator('canvas[data-drawn]')).toHaveCount(2)
})

test('se maneja con teclado, cabe en un móvil y es accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 12)
  await thumb(page, 2).focus()
  await page.keyboard.press('Space')
  await expect(box(page)).toHaveValue('2')
  await box(page).fill('2-')
  await expectFits(page)
  await expect(page.locator('canvas[data-drawn]').first()).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
