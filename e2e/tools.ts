import { PDFDocument } from '@cantoo/pdf-lib'
import type { Page } from '@playwright/test'
import { makeImage } from '../tests/fixtures/image'
import { makePdf } from '../tests/fixtures/make'
import type { ToolId } from '../src/tools/info'
import { choose, upload } from './helpers'

const onePdf = async (page: Page) => choose(page, upload('informe.pdf', await makePdf({ pages: 4 })))

/** Cómo dejar cada herramienta lista para pulsar su botón. Si falta una, no compila. */
const prepare: Record<ToolId, (page: Page) => Promise<void>> = {
  'unir-pdf': async (page) =>
    choose(page, upload('a.pdf', await makePdf({ pages: 1 })), upload('b.pdf', await makePdf({ pages: 2 }))),
  'dividir-pdf': async (page) => {
    await onePdf(page)
    await page.getByLabel('Cada varias páginas').check()
    await page.getByRole('textbox', { name: 'Páginas en cada PDF' }).fill('2')
  },
  'eliminar-paginas': async (page) => {
    await onePdf(page)
    await page.getByRole('button', { name: 'Página 1', exact: true }).click()
  },
  'ordenar-paginas': async (page) => {
    await onePdf(page)
    await page.getByRole('button', { name: /después/ }).first().click()
  },
  'rotar-pdf': async (page) => {
    await onePdf(page)
    await page.getByRole('button', { name: /derecha/ }).first().click()
  },
  'comprimir-pdf': async (page) => {
    // Con una foto, para que use todo lo que necesita del navegador.
    const doc = await PDFDocument.create()
    doc.addPage([200, 100]).drawImage(await doc.embedJpg(makeImage('jpeg', 1600, 800)), { width: 200, height: 100 })
    await choose(page, upload('foto.pdf', await doc.save()))
  },
  'reparar-pdf': onePdf,
  'jpg-a-pdf': (page) => choose(page, upload('foto.jpg', makeImage('jpeg'), 'image/jpeg')),
  'pdf-a-jpg': onePdf,
  'numeros-de-pagina': onePdf,
  'marca-de-agua': onePdf,
  'recortar-pdf': async (page) => {
    await onePdf(page)
    await page.getByRole('textbox', { name: 'Arriba' }).fill('10')
  },
  'desbloquear-pdf': async (page) =>
    choose(page, upload('informe.pdf', await makePdf({ pages: 2, ownerPassword: 'jefe' }))),
  'proteger-pdf': async (page) => {
    await onePdf(page)
    // Con todo a la vista, para comprobar también que cabe.
    await page.getByLabel('No permitir imprimir').check()
    for (const label of ['Contraseña de permisos', 'Repite la contraseña de permisos']) {
      await page.getByLabel(label, { exact: true }).fill('jefe')
    }
  },
}

export const tools = Object.entries(prepare).map(([id, ready]) => ({ id, ready }))
