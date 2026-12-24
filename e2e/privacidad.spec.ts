import { expect, test } from '@playwright/test'
import { runAndDownload } from './helpers'
import { tools } from './tools'

test('usar las herramientas no envía nada fuera ni deja nada guardado', async ({ page, context, baseURL }) => {
  test.slow()
  const outside: string[] = []
  const home = new URL(baseURL!).origin
  context.on('request', (request) => {
    const { protocol, origin } = new URL(request.url())
    if ((protocol.startsWith('http') && origin !== home) || request.method() !== 'GET') outside.push(request.url())
  })
  // Lo que la propia página bloquea no llega a pedirse, pero deja un error.
  page.on('console', (message) => message.type() === 'error' && outside.push(message.text()))
  page.on('websocket', (socket) => outside.push(socket.url()))

  await page.goto('./')
  for (const { id, ready } of tools) {
    await test.step(id, async () => {
      await page.goto(`./#/${id}`)
      await ready(page)
      await runAndDownload(page, page.locator('.primary'))
      await expect(page.getByRole('heading', { name: /listos?$/ })).toBeVisible()
    })
  }

  expect(outside).toEqual([])
  expect(await context.cookies()).toEqual([])
  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length,
  }))
  expect(stored).toEqual({ local: 0, session: 0, databases: 0, caches: 0, workers: 0 })
})
