import { expect, test } from '@playwright/test'
import { expectFits } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.goto('./')
})

test('muestra las herramientas en sus grupos', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué quieres hacer con tu PDF?')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Ordenar', 'Optimizar', 'Convertir', 'Editar', 'Seguridad'])
  await expect(page.locator('.catalog').getByRole('link')).toHaveText([
    ...['Unir PDF', 'Dividir PDF', 'Eliminar páginas', 'Ordenar páginas'],
    ...['Comprimir PDF', 'Reparar PDF'],
    ...['JPG a PDF', 'PDF a JPG'],
    ...['Rotar PDF', 'Números de página', 'Marca de agua', 'Recortar PDF'],
    ...['Desbloquear PDF', 'Proteger PDF'],
  ])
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

test('a 390 px nada se sale de la pantalla y los controles miden 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['./#/', './#/unir-pdf', './#/rotar-pdf']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expectFits(page)
  }
})
