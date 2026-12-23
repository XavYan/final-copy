import { PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'
import { colorAt, jpegSize, makeImage } from '../tests/fixtures/image'
import { makePdf } from '../tests/fixtures/make'
import { pixelsOf, textOf } from '../tests/fixtures/read'
import { choose, runAndDownload, upload } from './helpers'

/** Páginas con una foto cada una, a 576 puntos por pulgada. */
async function photos(count: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const bytes = makeImage('jpeg', 2400, 1200)
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([300, 200])
    page.drawImage(await doc.embedJpg(bytes), { width: 300, height: 150 })
    page.drawText(`Foto ${i + 1}`, { x: 10, y: 170 })
  }
  return doc.save()
}

async function sizesOf(bytes: Uint8Array): Promise<[number, number][]> {
  const doc = await PDFDocument.load(bytes)
  return doc.context.enumerateIndirectObjects().flatMap(([, object]) =>
    object instanceof PDFRawStream && object.dict.get(PDFName.of('Filter')) === PDFName.of('DCTDecode') ? [jpegSize(object.contents)] : [],
  )
}

test('reduce las fotos según el nivel y dice cuánto', async ({ page }) => {
  const original = await photos(1)
  await page.goto('./#/comprimir-pdf')
  await choose(page, upload('fotos.pdf', original))
  await expect(page.getByRole('radio', { name: /Recomendada/ })).toBeChecked()
  const sizes: number[] = []
  for (const [level, width] of [[/Baja/, 917], [/Recomendada/, 625], [/Extrema/, 400]] as const) {
    await page.getByRole('radio', { name: level }).check()
    const { name, bytes } = await runAndDownload(page, page.getByRole('button', { name: 'Comprimir y descargar' }))
    expect(name).toBe('fotos_comprimido.pdf')
    await expect(page.locator('.notes')).toHaveText(/^fotos\.pdf: de .+ a .+, un \d+ % menos\.$/)
    expect((await sizesOf(bytes))[0]![0]).toBe(width)
    expect(await textOf(bytes)).toEqual(['Foto 1'])
    const seen = await pixelsOf(bytes)
    expect([colorAt(seen, 0.1, 0.35), colorAt(seen, 0.9, 0.35), colorAt(seen, 0.1, 0.9), colorAt(seen, 0.9, 0.9)]).toEqual(['rojo', 'verde', 'azul', 'gris'])
    sizes.push(bytes.length)
    await page.getByRole('button', { name: 'Empezar de nuevo' }).click()
    await choose(page, upload('fotos.pdf', original))
  }
  expect(sizes).toEqual(sizes.toSorted((a, b) => b - a))
  expect(sizes[0]).toBeLessThan(original.length)
})

test('un PDF que solo tiene texto no se entrega', async ({ page }) => {
  await page.goto('./#/comprimir-pdf')
  await choose(page, upload('texto.pdf', await makePdf({ pages: 2 })))
  await page.getByRole('button', { name: 'Comprimir y descargar' }).click()
  await expect(page.getByRole('alert')).toHaveText('No se ha podido reducir texto.pdf. Conserva tu original.')
})

test('se puede cancelar a mitad', async ({ page }) => {
  await page.goto('./#/comprimir-pdf')
  await choose(page, upload('fotos.pdf', await photos(300)))
  await page.getByRole('button', { name: 'Comprimir y descargar' }).click()
  await expect(page.getByText(/^Paso \d+ de 300$/)).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('alert')).toHaveText('Has cancelado la operación. Tus archivos siguen aquí.')
  await expect(page.getByRole('button', { name: 'Comprimir y descargar' })).toBeEnabled()
})
