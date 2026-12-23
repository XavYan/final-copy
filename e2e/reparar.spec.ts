import { expect, test } from '@playwright/test'
import { cut, pageTexts, sample } from '../tests/fixtures/damage'
import { makePdf } from '../tests/fixtures/make'
import { textOf } from '../tests/fixtures/read'
import { choose, runAndDownload, upload } from './helpers'

test('un PDF cortado que Unir rechaza se repara y luego se une', async ({ page }) => {
  const damaged = upload('informe.pdf', cut(await sample(), 0.8))
  await page.goto('./#/unir-pdf')
  await choose(page, damaged)
  await expect(page.getByRole('alert')).toContainText('informe.pdf: No se puede leer este PDF porque está dañado.')

  await page.goto('./#/reparar-pdf')
  await choose(page, damaged)
  const { name, bytes } = await runAndDownload(page, page.getByRole('button', { name: 'Reparar y descargar' }))
  expect(name).toBe('informe_reparado.pdf')
  const texts = await textOf(bytes)
  expect(pageTexts).toEqual(expect.arrayContaining(texts.filter(Boolean)))
  await expect(page.locator('.warnings')).toContainText('informe.pdf')

  await page.getByRole('button', { name: 'Seguir con otra herramienta' }).click()
  await page.getByRole('link', { name: 'Unir PDF' }).click()
  // Hasta que no se abre el que viene de antes, el nuevo podría quedar delante.
  await expect(page.getByRole('button', { name: 'Quitar informe_reparado.pdf' })).toBeVisible()
  await choose(page, upload('b.pdf', await makePdf({ pages: 1 })))
  const joined = await runAndDownload(page, page.getByRole('button', { name: 'Unir y descargar' }))
  expect(await textOf(joined.bytes)).toEqual([...texts, 'Página 1'])
})

test('si no queda nada que recuperar, lo dice', async ({ page }) => {
  await page.goto('./#/reparar-pdf')
  await choose(page, upload('a.pdf', '%PDF-1.7\nhola'))
  await page.getByRole('button', { name: 'Reparar y descargar' }).click()
  await expect(page.getByRole('alert')).toHaveText('No se ha podido recuperar ninguna página. Prueba con otra copia del archivo.')
})
