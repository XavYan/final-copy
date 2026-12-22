import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('./')
})

test('muestra las herramientas en sus grupos', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué quieres hacer con tu PDF?')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Ordenar', 'Convertir', 'Editar'])
  await expect(page.getByRole('link', { name: 'Unir PDF' })).toHaveAttribute('href', '#/unir-pdf')
})

test('el buscador filtra y avisa si no hay resultados', async ({ page }) => {
  const search = page.getByRole('searchbox', { name: 'Buscar herramienta' })
  await search.fill('GIRAR')
  await expect(page.getByRole('main').getByRole('link')).toHaveText(['Rotar PDF'])
  await search.fill('zzz')
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('Ninguna herramienta coincide con tu búsqueda')
})

test('una dirección desconocida vuelve a la portada', async ({ page }) => {
  await page.goto('./#/no-existe')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué quieres hacer con tu PDF?')
  await expect(page).toHaveURL(/#\/$/)
})

test('no hay desplazamiento horizontal a 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits).toBe(true)
})
