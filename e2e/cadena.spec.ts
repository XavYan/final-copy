import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'
import { makeImage } from '../tests/fixtures/image'
import { makePdf } from '../tests/fixtures/make'
import { permissionsOf, textOf } from '../tests/fixtures/read'
import { choose, runAndDownload, upload } from './helpers'

test('numerar, poner marca, recortar, comprimir y proteger el mismo PDF', async ({ page }) => {
  const doc = await PDFDocument.load(await makePdf({ pages: 2 }))
  const photo = await doc.embedJpg(makeImage('jpeg', 1600, 800))
  for (const sheet of doc.getPages()) sheet.drawImage(photo, { x: 50, y: 120, width: 200, height: 100 })
  await page.goto('./#/numeros-de-pagina')
  await choose(page, upload('informe.pdf', await doc.save()))
  const finish = (name: string) => runAndDownload(page, page.getByRole('button', { name }))
  const goOn = async (tool: string) => {
    await page.getByRole('button', { name: 'Seguir con otra herramienta' }).click()
    await page.getByRole('link', { name: tool }).click()
  }

  await finish('Numerar y descargar')
  await goOn('Marca de agua')
  await expect(page.locator('.overlay text')).toHaveCount(2)
  await finish('Poner la marca y descargar')
  await goOn('Recortar PDF')
  await page.getByRole('textbox', { name: 'Izquierda' }).fill('5')
  const cropped = await finish('Recortar y descargar')
  await goOn('Comprimir PDF')
  const small = await finish('Comprimir y descargar')
  expect(small.bytes.length).toBeLessThan(cropped.bytes.length)
  await goOn('Proteger PDF')
  await page.getByLabel('Contraseña de apertura', { exact: true }).fill('clave')
  await page.getByLabel('Repite la contraseña de apertura', { exact: true }).fill('clave')
  const { name, bytes } = await finish('Proteger y descargar')

  expect(name).toBe('informe_numerado_marca_recortado_comprimido_protegido.pdf')
  await expect(textOf(bytes)).rejects.toThrow()
  expect(await textOf(bytes, 'clave')).toEqual(['Página 11BORRADOR', 'Página 22BORRADOR'])
  const { width, height } = (await PDFDocument.load(bytes, { password: 'clave' })).getPage(1).getCropBox()
  expect([width, height].map(Math.round)).toEqual([286, 400])
})

test('si se sigue con un PDF protegido, avisa de que pierde las restricciones', async ({ page }) => {
  await page.goto('./#/proteger-pdf')
  await choose(page, upload('informe.pdf', await makePdf({ pages: 2 })))
  await page.getByLabel('No permitir copiar el texto').check()
  await page.getByLabel('Contraseña de permisos', { exact: true }).fill('jefe')
  await page.getByLabel('Repite la contraseña de permisos', { exact: true }).fill('jefe')
  await runAndDownload(page, page.getByRole('button', { name: 'Proteger y descargar' }))
  await page.getByRole('button', { name: 'Seguir con otra herramienta' }).click()
  await page.getByRole('link', { name: 'Números de página' }).click()
  const { bytes } = await runAndDownload(page, page.getByRole('button', { name: 'Numerar y descargar' }))
  expect(await permissionsOf(bytes)).toBeNull()
  await expect(page.locator('.warnings')).toHaveText('informe_protegido.pdf tenía restricciones de uso y el resultado no las tiene.')
})
