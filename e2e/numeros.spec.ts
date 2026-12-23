import { expect, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { placeOf, textOf } from '../tests/fixtures/read'
import { choose, runAndDownload, upload } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.goto('./#/numeros-de-pagina')
  await choose(page, upload('informe.pdf', await makePdf({ pages: 4 })))
})

test('la vista previa enseña lo que sale, con portada, doble cara y texto propio', async ({ page }) => {
  const shown = page.locator('.overlay text')
  await expect(shown).toHaveText(['1', '2', '3', '4'])
  await expect(shown.first()).toHaveAttribute('text-anchor', 'middle')

  await page.getByRole('radio', { name: 'Abajo en el centro' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Abajo a la derecha' })).toBeChecked()
  await page.getByLabel('La primera página es la portada').check()
  await page.getByLabel('Doble cara').check()
  await page.getByRole('button', { name: 'Página {n} de {p}' }).click()
  await expect(shown).toHaveText(['Página 1 de 3', 'Página 2 de 3', 'Página 3 de 3'])
  await expect(shown.nth(0)).toHaveAttribute('text-anchor', 'start')
  await expect(shown.nth(1)).toHaveAttribute('text-anchor', 'end')

  await page.getByRole('textbox', { name: 'Texto' }).fill('Hoja {n}')
  await page.getByRole('textbox', { name: 'Primer número' }).fill('7')
  await page.getByRole('textbox', { name: 'Tamaño de la letra' }).fill('20')
  await page.getByRole('combobox', { name: 'Letra' }).selectOption('Times')
  await page.getByRole('textbox', { name: 'Páginas que se numeran' }).fill('1-3')
  await expect(shown).toHaveText(['Hoja 7', 'Hoja 8'])

  const { name, bytes } = await runAndDownload(page, page.getByRole('button', { name: 'Numerar y descargar' }))
  expect(name).toBe('informe_numerado.pdf')
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 2Hoja 7', 'Página 3Hoja 8', 'Página 4'])
  expect(await placeOf(bytes, 2, 'Hoja 7')).toEqual([{ x: 28, y: 28, size: 20, turn: 0 }])
})

test('explica lo que está mal escrito', async ({ page }) => {
  const button = page.getByRole('button', { name: 'Numerar y descargar' })
  const text = page.getByRole('textbox', { name: 'Texto' })
  await text.fill('Ω {n}')
  await expect(text).toHaveAccessibleDescription('La letra no tiene este carácter: Ω.')
  await expect(button).toBeDisabled()
  await expect(page.locator('.overlay text')).toHaveCount(0)
  await text.fill('{n}')
  const first = page.getByRole('textbox', { name: 'Primer número' })
  await first.fill('')
  await expect(first).toHaveValue('')
  await expect(first).toHaveAccessibleDescription('Escribe un número del 0 al 99.999.')
  await expect(button).toBeDisabled()
  await first.fill('007')
  await expect(first).toHaveValue('007')
  await expect(page.locator('.overlay text').first()).toHaveText('7')
  await expect(button).toBeEnabled()
})
