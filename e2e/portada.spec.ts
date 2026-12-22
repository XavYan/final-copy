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

test('a 390 px nada se sale de la pantalla y los controles miden 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['./#/', './#/unir-pdf']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const problems = await page.evaluate(() => {
      const visible = [...document.querySelectorAll('h1, h2, p, a, button, label')].filter((el) => el.getClientRects().length)
      const outside = visible.filter((el) => {
        const box = el.getBoundingClientRect()
        return box.left < 0 || box.right > innerWidth || el.scrollWidth > el.clientWidth + 1
      })
      const small = visible.filter((el) => el.matches('a, button, label') && el.getBoundingClientRect().height < 44)
      const scrolls = document.documentElement.scrollWidth > document.documentElement.clientWidth
      return { outside: outside.map((e) => e.outerHTML), small: small.map((e) => e.outerHTML), scrolls }
    })
    expect(problems).toEqual({ outside: [], small: [], scrolls: false })
  }
})
