import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { textOf } from '../tests/fixtures/read'
import { expectFits, runAndDownload, upload } from './helpers'
import { tools } from './tools'

async function check(page: Page): Promise<void> {
  await expectFits(page)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
}

test('la portada es accesible y cabe en la pantalla', async ({ page }) => {
  await page.goto('./')
  await check(page)
  await page.getByRole('searchbox').fill('zzz')
  await check(page)
})

for (const { id, ready } of tools) {
  test(`${id}: cada paso es accesible, cabe y tiene su botón a la vista`, async ({ page }) => {
    await page.goto(`./#/${id}`)
    await check(page)
    await ready(page)
    const action = page.locator('.primary')
    await expect(action).toBeEnabled()
    await expect(action).toBeInViewport({ ratio: 1 })
    await check(page)
    await runAndDownload(page, action)
    await expect(page.getByRole('heading', { name: /listos?$/ })).toBeVisible()
    await expect(action).toBeInViewport({ ratio: 1 })
    await check(page)
  })
}

/** Avanza con el tabulador hasta que el foco está en lo que se busca. */
async function tabTo(page: Page, name: string | RegExp): Promise<void> {
  // Safari solo recorre los enlaces con Alt.
  const key = test.info().project.name.includes('webkit') ? 'Alt+Tab' : 'Tab'
  const matches = (text: string) => (typeof name === 'string' ? text === name : name.test(text))
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press(key)
    const text = await page.evaluate(() => {
      const el = document.activeElement
      return (el?.getAttribute('aria-label') ?? el?.textContent ?? '').trim()
    })
    if (matches(text)) return
  }
  throw new Error(`No se llega a «${name}» con el teclado`)
}

test('Unir PDF de principio a fin solo con el teclado', async ({ page }) => {
  await page.goto('./')
  await tabTo(page, 'Unir PDF')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Unir PDF' })).toBeFocused()

  // Se espera desde antes: Playwright tarda un poco en empezar a escuchar.
  const chooser = page.waitForEvent('filechooser')
  await tabTo(page, 'Elegir archivos PDF')
  await page.keyboard.press('Enter')
  await (await chooser).setFiles([
    upload('a.pdf', await makePdf({ pages: 2 })),
    upload('b.pdf', await makePdf({ pages: 1 })),
  ])
  await expect(page.locator('.files li')).toHaveCount(2)

  await tabTo(page, 'Bajar a.pdf')
  await page.keyboard.press('Enter')
  await expect(page.locator('.files strong')).toHaveText(['b.pdf', 'a.pdf'])

  await tabTo(page, 'Unir y descargar')
  // Recién aparecido no hace caso durante medio segundo.
  await expect(page.locator('.primary')).not.toHaveAttribute('aria-disabled')
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  expect(await textOf(new Uint8Array(await readFile(await download.path())))).toEqual(['Página 1', 'Página 1', 'Página 2'])
  await expect(page.getByRole('heading', { name: 'Tu archivo está listo' })).toBeFocused()

  await tabTo(page, 'Empezar de nuevo')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Elegir archivos PDF' })).toBeVisible()
})
