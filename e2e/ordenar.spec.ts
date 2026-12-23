import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { textOf } from '../tests/fixtures/read'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const items = (page: Page) => page.locator('.pages li')
const numbers = (page: Page) => page.locator('.page-number')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const sort = (page: Page) => button(page, 'Ordenar y descargar')

async function open(page: Page, pages: number): Promise<void> {
  await page.goto('./#/ordenar-paginas')
  await choose(page, upload('informe.pdf', await makePdf({ pages })))
  await expect(items(page)).toHaveCount(pages)
}

test('se mueve con los botones, sin perder el foco', async ({ page }) => {
  await open(page, 3)
  await expect(button(page, 'Mover antes la página 1')).toBeDisabled()
  await expect(button(page, 'Mover después la página 3')).toBeDisabled()
  await button(page, 'Mover antes la página 3').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Mover antes la página 3')).toBeFocused()
  await expect(page.getByText('Página 3, posición 2 de 3')).toBeAttached()
  await page.keyboard.press('Enter')
  await expect(numbers(page)).toHaveText(['3', '1', '2'])
  await expect(button(page, 'Mover después la página 3')).toBeFocused()
  await button(page, 'Mover después la página 1').click()
  await expect(numbers(page)).toHaveText(['3', '2', '1'])

  const { name, bytes } = await runAndDownload(page, sort(page))
  expect(name).toBe('informe_ordenado.pdf')
  expect(await textOf(bytes)).toEqual(['Página 3', 'Página 2', 'Página 1'])
})

test('se mueve arrastrando', async ({ page, isMobile }) => {
  test.skip(isMobile, 'En el móvil se usan los botones')
  await open(page, 4)
  await items(page).nth(0).dragTo(items(page).nth(2))
  await expect(numbers(page)).toHaveText(['2', '3', '1', '4'])
  await items(page).nth(3).dragTo(items(page).nth(0))
  await expect(numbers(page)).toHaveText(['4', '2', '3', '1'])
})

test('se quitan páginas, se añade otro PDF y se restablece', async ({ page }) => {
  await open(page, 2)
  await button(page, 'Quitar la página 1').click()
  await expect(button(page, 'Quitar la página 2')).toBeFocused()
  await button(page, 'Quitar la página 2').click()
  await expect(page.getByText('Has quitado todas las páginas.')).toBeInViewport()
  await expect(page.locator('.pages')).toBeFocused()
  await expect(page.getByText('Deja al menos una página.')).toBeVisible()
  await expect(sort(page)).toBeDisabled()
  await button(page, 'Restablecer').click()
  await button(page, 'Quitar la página 1').click()

  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Añadir otro PDF').click()])
  await chooser.setFiles(upload('anexo.pdf', await makePdf({ pages: 2 })))
  await expect(numbers(page)).toHaveText(['2informe.pdf', '1anexo.pdf', '2anexo.pdf'])
  await button(page, 'Mover antes la página 1 de anexo.pdf').click()
  const { bytes } = await runAndDownload(page, sort(page))
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 2', 'Página 2'])
})

test('Restablecer recupera las páginas de todos los archivos', async ({ page }) => {
  await open(page, 2)
  await choose(page, upload('anexo.pdf', await makePdf({ pages: 1 })))
  await button(page, 'Quitar la página 2 de informe.pdf').click()
  await button(page, 'Mover antes la página 1 de anexo.pdf').click()
  await expect(numbers(page)).toHaveText(['1anexo.pdf', '1informe.pdf'])
  await button(page, 'Restablecer').focus()
  await page.keyboard.press('Enter')
  await expect(numbers(page)).toHaveText(['1informe.pdf', '2informe.pdf', '1anexo.pdf'])
  await expect(button(page, 'Restablecer')).toBeFocused()
})

test('distingue dos archivos que se llaman igual', async ({ page }) => {
  await open(page, 1)
  await choose(page, upload('informe.pdf', await makePdf({ pages: 1 })))
  await button(page, 'Quitar la página 1 de informe.pdf, archivo 1').click()
  await expect(items(page)).toHaveCount(1)
})

test('cabe en un móvil y es accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 5)
  await choose(page, upload('Un nombre de archivo larguísimo que no cabe en la miniatura.pdf', await makePdf({ pages: 3 })))
  await expect(items(page)).toHaveCount(8)
  await expect(page.locator('canvas[data-drawn]').first()).toBeVisible()
  await expectFits(page)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
