import { expect, test } from '@playwright/test'
import { makePdf } from '../tests/fixtures/make'
import { permissionsOf, textOf } from '../tests/fixtures/read'
import { choose, runAndDownload, upload } from './helpers'

test('protege, sigue con Desbloquear y recupera el texto', async ({ page }) => {
  await page.goto('./#/proteger-pdf')
  await choose(page, upload('nomina.pdf', await makePdf({ pages: 2 })))
  const button = page.getByRole('button', { name: 'Proteger y descargar' })
  await expect(page.getByText('Escribe una contraseña de apertura o elige alguna restricción.')).toBeVisible()
  await expect(button).toBeDisabled()
  const open = page.getByLabel('Contraseña de apertura', { exact: true })
  const again = page.getByLabel('Repite la contraseña de apertura', { exact: true })
  await open.fill('ñandú€')
  await again.fill('ñand')
  // A medio escribir no se dice que esté mal.
  await expect(page.getByText('No coincide con la de arriba.')).toHaveCount(0)
  await again.fill('nandu')
  await expect(again).toHaveAccessibleDescription('No coincide con la de arriba.')
  await expect(open).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Mostrar: Contraseña de apertura' }).click()
  await expect(open).toHaveAttribute('type', 'text')
  await again.fill('ñandú€')

  await expect(page.getByLabel('Contraseña de permisos', { exact: true })).toHaveCount(0)
  await page.getByLabel('No permitir copiar el texto').check()
  await page.getByLabel('Contraseña de permisos', { exact: true }).fill('jefe')
  await page.getByLabel('Repite la contraseña de permisos', { exact: true }).fill('jefe')
  const { name, bytes } = await runAndDownload(page, button)
  expect(name).toBe('nomina_protegido.pdf')
  expect(await textOf(bytes, 'ñandú€')).toEqual(['Página 1', 'Página 2'])
  expect((await permissionsOf(bytes, 'ñandú€'))!.length).toBeGreaterThan(1)

  await page.getByRole('button', { name: /Seguir/ }).click()
  await page.getByRole('link', { name: 'Desbloquear PDF' }).click()
  const dialog = page.getByRole('dialog', { name: 'nomina_protegido.pdf tiene contraseña' })
  await dialog.getByLabel('Contraseña').fill('ñandú€')
  await page.keyboard.press('Enter')
  const free = await runAndDownload(page, page.getByRole('button', { name: 'Desbloquear y descargar' }))
  expect(await textOf(free.bytes)).toEqual(['Página 1', 'Página 2'])
})
