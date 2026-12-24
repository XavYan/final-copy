import AxeBuilder from '@axe-core/playwright'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const action = (page: Page) => page.getByRole('button', { name: 'Recortar y descargar' })
const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const sheet = (page: Page) => page.locator('.crop-page')
const sizes = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPages().map((page) => [page.getCropBox().width, page.getCropBox().height].map(Math.round))

/** De una parte de la página, de 0 a 1, a un punto de la pantalla. */
async function placeIn(page: Page) {
  await sheet(page).scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await sheet(page).boundingBox())!
  return ([across, down]: [number, number]): [number, number] => [x + across * width, y + down * height]
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const at = await placeIn(page)
  await page.mouse.move(...at(from))
  await page.mouse.down()
  await page.mouse.move(...at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]))
  await page.mouse.move(...at(to))
  await page.mouse.up()
}

/** Lo que se quita por arriba, por la derecha, por abajo y por la izquierda, en milímetros. */
async function expectCut(page: Page, expected: number[]) {
  const read = async () => {
    const texts = await Promise.all(['Arriba', 'Derecha', 'Abajo', 'Izquierda'].map((name) => box(page, name).inputValue()))
    return texts.map((text) => Number(text.replace(',', '.')))
  }
  await expect(async () => {
    const cut = await read()
    cut.forEach((value, i) => expect(Math.abs(value - expected[i]!), `${cut}`).toBeLessThan(1))
  }).toPass({ timeout: 3000 })
}

// 100 × 200 mm, para que las cuentas sean fáciles.
const paper: [number, number] = [(100 * 72) / 25.4, (200 * 72) / 25.4]

test.beforeEach(async ({ page }) => {
  await page.goto('./#/recortar-pdf')
  await choose(page, upload('informe.pdf', await makePdf({ pages: 3, size: paper })))
  await expect(sheet(page)).toBeVisible()
})

test('se dibuja el área, se mueve y se cambia desde una esquina', async ({ page }) => {
  await expect(page.getByText('Marca la parte de la página que quieres conservar.')).toBeVisible()
  await expect(page.getByText('Recortar oculta lo de fuera, no lo borra. No sirve para tapar datos privados.')).toBeVisible()
  // Una pulsación sin arrastrar no marca nada.
  await page.mouse.click(...(await placeIn(page))([0.5, 0.5]))
  await expectCut(page, [0, 0, 0, 0])

  await drag(page, [0.2, 0.2], [0.7, 0.6])
  await expectCut(page, [40, 30, 80, 20])
  await drag(page, [0.45, 0.4], [0.55, 0.5])
  await expectCut(page, [60, 20, 60, 30])
  await drag(page, [0.3, 0.3], [0.1, 0.1])
  await expectCut(page, [20, 20, 60, 10])
  // Fuera del área se dibuja otra.
  await drag(page, [0.95, 0.95], [0.4, 0.75])
  await expectCut(page, [150, 5, 10, 40])
  await expectFits(page)

  await page.getByRole('button', { name: 'Restablecer' }).click()
  await expectCut(page, [0, 0, 0, 0])
  await expect(action(page)).toBeDisabled()
})

test('con el teclado y en milímetros, en una sola página', async ({ page }) => {
  await page.getByRole('button', { name: 'Página siguiente' }).click()
  await expect(page.getByRole('textbox', { name: /^Página/ })).toHaveValue('2')
  await page.getByLabel('Solo la que se ve, la 2').check()
  await box(page, 'Arriba').fill('20,5')
  await expect(page.getByText('Quedan 100 × 179,5 mm.')).toBeVisible()
  await expect(box(page, 'Arriba')).toHaveValue('20,5')
  await box(page, 'Izquierda').fill('diez')
  await expect(box(page, 'Izquierda')).toHaveAccessibleDescription('Escribe un número, como 12,5.')
  await expect(action(page)).toBeDisabled()
  await box(page, 'Izquierda').fill('99')
  await expect(page.getByText('Quitas demasiado.')).toBeVisible()
  await expect(action(page)).toBeDisabled()
  await box(page, 'Izquierda').fill('10')

  await page.getByRole('button', { name: 'Esquina de abajo a la derecha' }).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  await expectCut(page, [20.5, 1, 2, 10])
  await page.getByRole('button', { name: 'Área que se conserva' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expectCut(page, [20.5, 0, 2, 11])
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  const { name, bytes } = await runAndDownload(page, action(page))
  expect(name).toBe('informe_recortado.pdf')
  const whole = paper.map(Math.round)
  expect(await sizes(bytes)).toEqual([whole, [252, 503], whole])
})

test('con el dedo', async ({ page, browserName, hasTouch }) => {
  test.skip(browserName !== 'chromium' || !hasTouch, 'Solo Chromium deja simular un dedo de verdad.')
  const finger = await page.context().newCDPSession(page)
  const at = await placeIn(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', place?: [number, number]) => {
    const [x, y] = place ? at(place) : [0, 0]
    return finger.send('Input.dispatchTouchEvent', { type, touchPoints: place ? [{ x, y }] : [] })
  }
  await touch('touchStart', [0.2, 0.2])
  for (const step of [0.3, 0.4, 0.5, 0.6]) await touch('touchMove', [step, step])
  await touch('touchEnd')
  await expectCut(page, [40, 40, 80, 20])
  await touch('touchStart', [0.6, 0.6])
  for (const step of [0.65, 0.7, 0.75, 0.8]) await touch('touchMove', [step, step])
  await touch('touchEnd')
  await expectCut(page, [40, 20, 40, 20])
})
