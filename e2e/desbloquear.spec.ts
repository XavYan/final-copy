import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { textOf } from '../tests/fixtures/read'
import { choose, runAndDownload, upload } from './helpers'

const unlock = (page: Page) => page.getByRole('button', { name: 'Desbloquear y descargar' })

test.beforeEach(async ({ page }) => {
  await page.goto('./#/desbloquear-pdf')
})

test('pide la contraseña y entrega una copia que se abre sin ella', async ({ page }) => {
  await choose(page, upload('nomina.pdf', await makePdf({ pages: 2, userPassword: 'ñandú€' })))
  const dialog = page.getByRole('dialog', { name: 'nomina.pdf tiene contraseña' })
  await dialog.getByLabel('Contraseña').fill('mala')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText('La contraseña no es correcta. Vuelve a escribirla.')
  await dialog.getByLabel('Contraseña').fill('ñandú€')
  await page.keyboard.press('Enter')
  const { name, bytes } = await runAndDownload(page, unlock(page))
  expect(name).toBe('nomina_desbloqueado.pdf')
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 2'])
})

test('quita las restricciones sin pedir contraseña', async ({ page }) => {
  await choose(page, upload('a.pdf', await makePdf({ pages: 1, ownerPassword: 'x', permissions: { copying: false } })))
  const { bytes } = await runAndDownload(page, unlock(page))
  expect(await textOf(bytes)).toEqual(['Página 1'])
  await expect(page.locator('.warnings')).toHaveCount(0)
})

test('si no estaba protegido, lo dice y no descarga nada', async ({ page }) => {
  await choose(page, upload('libre.pdf', await makePdf({ pages: 1 })))
  await unlock(page).click()
  await expect(page.getByRole('alert')).toHaveText('libre.pdf no estaba protegido.')
  await expect(unlock(page)).toBeFocused()
})
