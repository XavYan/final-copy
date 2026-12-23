import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { textOf } from '../tests/fixtures/read'
import { choose, expectFits, runAndDownload, upload } from './helpers'

const invalid = 'Este archivo no es del tipo que necesita la herramienta. Elige otro.'
const wrongPassword = 'La contraseña no es correcta. Vuelve a escribirla.'

const join = (page: Page) => page.getByRole('button', { name: 'Unir y descargar' })
const names = (page: Page) => page.locator('.files strong')
const pdf = async (name: string, pages: number, more = {}) => upload(name, await makePdf({ pages, ...more }))

test.beforeEach(async ({ page }) => {
  await page.goto('./#/unir-pdf')
})

test('une dos PDF y descarga el resultado', async ({ page }) => {
  await expect(page).toHaveTitle('Unir PDF | Final Copy')
  await choose(page, await pdf('a.pdf', 2), await pdf('b.pdf', 1))
  await expect(names(page)).toHaveText(['a.pdf', 'b.pdf'])
  await expect(page.getByText('2 páginas, ')).toBeVisible()
  const { name, bytes } = await runAndDownload(page, join(page))
  expect(name).toBe('unido.pdf')
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 2', 'Página 1'])
  await expect(page.getByRole('heading', { name: 'Tu archivo está listo' })).toBeFocused()

  const [again] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Descargar otra vez' }).click(),
  ])
  expect(again.suggestedFilename()).toBe('unido.pdf')

  await page.getByRole('button', { name: 'Empezar de nuevo' }).click()
  await expect(page.getByRole('button', { name: 'Elegir archivos PDF' })).toBeVisible()
  await expect(names(page)).toHaveCount(0)
})

test('con un solo archivo explica por qué no se puede unir', async ({ page }) => {
  await choose(page, await pdf('a.pdf', 1))
  await expect(join(page)).toBeDisabled()
  await expect(page.getByText('Añade al menos dos PDF para unirlos.')).toBeVisible()
  await choose(page, await pdf('b.pdf', 1))
  await expect(join(page)).toBeEnabled()
})

test('sube, baja y quita archivos con los botones', async ({ page }) => {
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 2), await pdf('c.pdf', 3))
  await page.getByRole('button', { name: 'Subir c.pdf' }).click()
  await page.getByRole('button', { name: 'Bajar a.pdf' }).click()
  await expect(names(page)).toHaveText(['c.pdf', 'a.pdf', 'b.pdf'])
  await page.getByRole('button', { name: 'Quitar a.pdf' }).click()
  await expect(names(page)).toHaveText(['c.pdf', 'b.pdf'])
  const { bytes } = await runAndDownload(page, join(page))
  expect(await textOf(bytes)).toHaveLength(5)
  expect((await textOf(bytes))[2]).toBe('Página 3')
})

test('se reordena con el teclado sin perder el foco', async ({ page }) => {
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1), await pdf('c.pdf', 2))
  await page.getByRole('button', { name: 'Subir c.pdf' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Subir c.pdf' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(names(page)).toHaveText(['c.pdf', 'a.pdf', 'b.pdf'])
  await expect(page.getByRole('button', { name: 'Bajar c.pdf' })).toBeFocused()
  await expect(page.getByText('c.pdf, posición 1 de 3')).toBeAttached()
  const { bytes } = await runAndDownload(page, join(page))
  expect(await textOf(bytes)).toEqual(['Página 1', 'Página 2', 'Página 1', 'Página 1'])
})

test('se reordena arrastrando', async ({ page, isMobile }) => {
  test.skip(isMobile, 'En el móvil se usan los botones')
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1), await pdf('c.pdf', 1))
  await page.locator('.files li').nth(0).dragTo(page.locator('.files li').nth(2))
  await expect(names(page)).toHaveText(['b.pdf', 'c.pdf', 'a.pdf'])
})

test('ordena por nombre entendiendo los números', async ({ page }) => {
  await choose(page, await pdf('10.pdf', 1), await pdf('Ñu.pdf', 1), await pdf('2.pdf', 1), await pdf('nube.pdf', 1))
  await page.getByRole('button', { name: 'Ordenar por nombre' }).click()
  await expect(names(page)).toHaveText(['2.pdf', '10.pdf', 'nube.pdf', 'Ñu.pdf'])
})

test('pide la contraseña y permite corregirla', async ({ page }) => {
  await choose(page, await pdf('protegido.pdf', 1, { userPassword: 'abc' }), await pdf('b.pdf', 1))
  const dialog = page.getByRole('dialog', { name: 'protegido.pdf tiene contraseña' })
  await expect(dialog.getByLabel('Contraseña')).toBeFocused()
  await dialog.getByLabel('Contraseña').fill('mala')
  await dialog.getByRole('button', { name: 'Abrir', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText(wrongPassword)
  // Un segundo fallo también se nota: el campo se vacía y sigue el mensaje.
  await dialog.getByLabel('Contraseña').fill('otra')
  await page.keyboard.press('Enter')
  await expect(dialog.getByLabel('Contraseña')).toHaveValue('')
  await expect(dialog.getByRole('alert')).toHaveText(wrongPassword)
  await expect(dialog.getByLabel('Contraseña')).toBeFocused()
  await dialog.getByLabel('Contraseña').fill('abc')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(names(page)).toHaveText(['protegido.pdf', 'b.pdf'])
  const { bytes } = await runAndDownload(page, join(page))
  expect(await textOf(bytes)).toHaveLength(2)
  await expect(page.getByText('protegido.pdf tenía contraseña y el resultado no la tiene.')).toBeVisible()
})

test('se puede dejar sin abrir un archivo con contraseña', async ({ page }) => {
  await choose(page, await pdf('protegido.pdf', 1, { userPassword: 'abc' }), await pdf('b.pdf', 1))
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await expect(names(page)).toHaveText(['b.pdf'])
})

test('rechaza lo que no es un PDF y conserva los demás', async ({ page }) => {
  await choose(page, await pdf('a.pdf', 1), upload('notas.pdf', 'hola'), await pdf('b.pdf', 1))
  await expect(page.getByRole('alert')).toHaveText(`notas.pdf: ${invalid}`)
  await expect(names(page)).toHaveText(['a.pdf', 'b.pdf'])
})

/** El trabajo nunca termina, para poder cancelarlo con calma. */
async function neverEnds(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (this: Worker, message: any, ...rest: any[]) {
      if (message.type === 'run') Object.assign(globalThis, { stuckWorker: this })
      else (send as any).call(this, message, ...rest)
    }
  })
  await page.reload()
}

test('cancelar conserva los archivos', async ({ page }) => {
  await neverEnds(page)
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1))
  await join(page).click()
  await expect(page.getByRole('progressbar')).toBeVisible()
  const cancel = page.getByRole('button', { name: 'Cancelar' })
  await expect(cancel).toBeFocused()
  await cancel.click()
  await expect(page.getByRole('alert')).toHaveText('Has cancelado la operación. Tus archivos siguen aquí.')
  await expect(names(page)).toHaveText(['a.pdf', 'b.pdf'])
  await expect(join(page)).toBeEnabled()
  await expect(join(page)).toBeFocused()
})

test('el avance no quita el foco de donde esté', async ({ page }) => {
  await neverEnds(page)
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1))
  await join(page).click()
  await expect(page.getByRole('button', { name: 'Cancelar' })).toBeFocused()
  const back = page.getByRole('link', { name: 'Volver a las herramientas' })
  await back.focus()
  for (const done of [0, 1]) {
    await page.evaluate((n) => {
      const data = { type: 'progress', done: n, total: 2 }
      ;(globalThis as any).stuckWorker.dispatchEvent(new MessageEvent('message', { data }))
    }, done)
    await expect(page.getByText(`Paso ${done + 1} de 2`)).toBeVisible()
    await expect(back).toBeFocused()
  }
  await expect(page.getByRole('button', { name: 'Cancelar' })).toBeEnabled()
  await expect(back).toBeFocused()
})

test('un doble clic no cancela lo que acaba de empezar', async ({ page }) => {
  await neverEnds(page)
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1))
  await expect(join(page)).toBeEnabled()
  const box = (await join(page).boundingBox())!
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2, { delay: 40 })
  const cancel = page.getByRole('button', { name: 'Cancelar' })
  await expect(cancel).toBeEnabled()
  // Y un doble clic en «Cancelar» no vuelve a empezar.
  const place = (await cancel.boundingBox())!
  await page.mouse.dblclick(place.x + place.width / 2, place.y + place.height - 10, { delay: 40 })
  await expect(join(page)).toBeEnabled()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
})

test('un archivo soltado a destiempo no saca de la web', async ({ page }) => {
  const dropped = () =>
    page.evaluate(() => {
      const data = new DataTransfer()
      data.items.add(new File(['x'], 'suelto.pdf', { type: 'application/pdf' }))
      return ['dragover', 'drop'].map((type) => {
        const event = new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true })
        document.body.dispatchEvent(event)
        return event.defaultPrevented
      })
    })
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1))
  await runAndDownload(page, join(page))
  expect(await dropped()).toEqual([true, true])
  await expect(page.getByRole('heading', { name: 'Tu archivo está listo' })).toBeVisible()
  await page.goto('./#/')
  expect(await dropped()).toEqual([true, true])
})

test('se pueden soltar archivos en la pantalla de carga', async ({ page }) => {
  const bytes = [...(await makePdf({ pages: 2 }))]
  await expect(page.getByRole('button', { name: 'Elegir archivos PDF' })).toBeVisible()
  await page.evaluate((list) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(list)], 'soltado.pdf', { type: 'application/pdf' }))
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
  }, bytes)
  await expect(names(page)).toHaveText(['soltado.pdf'])
})

test('con el tabulador, ningún botón queda tapado por el botón fijo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  // Con el aviso de peso, la barra es más alta.
  await page.addInitScript(() => Object.assign(globalThis, { largeTotalForTests: 1000 }))
  await page.reload()
  await choose(page, ...(await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((n) => pdf(`${n}.pdf`, 1)))))
  await expect(names(page)).toHaveCount(8)
  // Mientras se abren, la lista no admite el foco.
  await expect(join(page)).toBeEnabled()
  await page.getByRole('button', { name: 'Bajar 1.pdf' }).focus()
  await expect(page.getByRole('button', { name: 'Bajar 1.pdf' })).toBeFocused()
  for (let i = 0; i < 20; i++) {
    const hidden = await page.evaluate(() => {
      const focused = document.activeElement!.getBoundingClientRect()
      const bar = document.querySelector('.action')!
      return !bar.contains(document.activeElement) && focused.bottom > bar.getBoundingClientRect().top
    })
    expect(hidden).toBe(false)
    await page.keyboard.press('Tab')
  }
})

test('sigue con otra herramienta sin volver a cargar el resultado', async ({ page }) => {
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1))
  await runAndDownload(page, join(page))
  await page.getByRole('button', { name: 'Seguir con otra herramienta' }).dblclick()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué quieres hacer con unido.pdf?')
  // Salir antes de que se abra no lo pierde.
  await page.evaluate(() => {
    const proto = Worker.prototype as any
    proto.original = proto.postMessage
    proto.postMessage = () => {}
  })
  await page.getByRole('link', { name: 'Unir PDF' }).click()
  await expect(page.getByText('Abriendo unido.pdf')).toBeVisible()
  await page.getByRole('link', { name: 'Volver a las herramientas' }).click()
  await page.evaluate(() => {
    const proto = Worker.prototype as any
    proto.postMessage = proto.original
  })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué quieres hacer con unido.pdf?')
  await page.getByRole('link', { name: 'Unir PDF' }).click()
  await expect(names(page)).toHaveText(['unido.pdf'])
  await expect(page.getByText('2 páginas, ')).toBeVisible()
  // Entrar y salir sin hacer nada tampoco lo pierde.
  await page.getByRole('link', { name: 'Volver a las herramientas' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué quieres hacer con unido.pdf?')
  await page.getByRole('link', { name: 'Unir PDF' }).click()
  await expect(names(page)).toHaveText(['unido.pdf'])
  await choose(page, await pdf('c.pdf', 1))
  await runAndDownload(page, join(page))
  // Ya se ha usado: volver a la portada no lo ofrece otra vez.
  await page.getByRole('link', { name: 'Volver a las herramientas' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué quieres hacer con tu PDF?')
})

test('avisa cuando los archivos pesan mucho, pero deja continuar', async ({ page }) => {
  await page.addInitScript(() => Object.assign(globalThis, { largeTotalForTests: 1000 }))
  await page.reload()
  await choose(page, await pdf('a.pdf', 1), await pdf('b.pdf', 1))
  await expect(page.getByText('en total. Puede ir lento o fallar, sobre todo en el móvil.')).toBeVisible()
  await runAndDownload(page, join(page))
})

test('cada paso se ve entero en un móvil y es accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const check = async () => {
    await expectFits(page)
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  }
  await check()
  const long = 'informe-anual-de-la-comunidad-de-propietarios-definitivo-revisado-y-firmado.pdf'
  await choose(page, upload('no.pdf', 'hola'), await pdf(long, 1), await pdf('protegido.pdf', 1, { userPassword: 'abc' }))
  await page.getByRole('dialog').waitFor()
  await check()
  await page.getByRole('textbox', { name: 'Contraseña' }).fill('abc')
  await page.keyboard.press('Enter')
  await expect(names(page)).toHaveCount(2)
  await check()
  // El botón principal está siempre a la vista.
  await expect(join(page)).toBeInViewport({ ratio: 1 })
  await runAndDownload(page, join(page))
  await check()
})
