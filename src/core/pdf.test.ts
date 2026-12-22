import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { file, makePdf } from '../../tests/fixtures/make'
import { messageFor } from './errors'
import { inspectPdf, openPdf, savePdf } from './pdf'

test('cuenta las páginas de un PDF normal', async () => {
  expect(await inspectPdf(file(await makePdf({ pages: 3 })))).toEqual({ pageCount: 3, needsPassword: false })
})

test('avisa de que hace falta la contraseña de apertura', async () => {
  expect(await inspectPdf(file(await makePdf({ pages: 1, userPassword: 'abc' })))).toEqual({
    pageCount: 0,
    needsPassword: true,
  })
})

test('un PDF que solo tiene restricciones se abre sin pedir nada', async () => {
  const restringido = file(await makePdf({ pages: 2, ownerPassword: 'x' }))
  expect(await inspectPdf(restringido)).toEqual({ pageCount: 2, needsPassword: false })
  expect((await openPdf({ ...restringido, password: 'da igual' })).getPageCount()).toBe(2)
})

test('distingue la contraseña correcta de la incorrecta', async () => {
  const protegido = file(await makePdf({ pages: 2, userPassword: 'abc' }))
  await expect(openPdf(protegido)).rejects.toMatchObject({ code: 'contrasena' })
  await expect(openPdf({ ...protegido, password: 'mala' })).rejects.toMatchObject({ code: 'contrasena' })
  await expect(inspectPdf({ ...protegido, password: 'mala' })).rejects.toMatchObject({ code: 'contrasena' })
  expect(await inspectPdf({ ...protegido, password: 'abc' })).toEqual({ pageCount: 2, needsPassword: false })
})

test.each([{ userPassword: 'abc' }, { ownerPassword: 'x' }])('lo guardado se abre sin contraseña: %o', async (claves) => {
  const protegido = file(await makePdf({ pages: 2, ...claves }))
  const guardado = await savePdf(await openPdf({ ...protegido, password: 'abc' }))
  expect((await PDFDocument.load(guardado)).getPageCount()).toBe(2)
})

test('rechaza lo que no es un PDF', async () => {
  await expect(openPdf(file(new TextEncoder().encode('hola')))).rejects.toMatchObject({ code: 'no-valido' })
  await expect(openPdf(file(new Uint8Array()))).rejects.toMatchObject({ code: 'no-valido' })
})

test('acepta un PDF con bytes sueltos antes de la cabecera', async () => {
  const pdf = await makePdf({ pages: 1 })
  const bytes = new Uint8Array(pdf.length + 20).fill(10)
  bytes.set(pdf, 20)
  expect((await openPdf(file(bytes))).getPageCount()).toBe(1)
})

test('un PDF cortado nunca se abre con menos contenido del que tenía', async () => {
  const doc = await PDFDocument.create()
  for (let n = 1; n <= 3; n++) doc.addPage([300, 400]).drawText(`Hoja ${n}`)
  const pdf = await doc.save({ useObjectStreams: false })
  await expect(openPdf(file(pdf.slice(0, 200)))).rejects.toMatchObject({ code: 'danado' })
  let abiertos = 0
  for (let length = 200; length < pdf.length; length += 25) {
    const cortado = await openPdf(file(pdf.slice(0, length))).catch((error) => {
      expect(error).toMatchObject({ code: 'danado' })
      return null
    })
    if (!cortado) continue
    abiertos++
    expect(cortado.getPages().filter((page) => page.node.Contents())).toHaveLength(3)
  }
  // Si solo falta el índice del final, el documento sí se recupera.
  expect(abiertos).toBeGreaterThan(0)
})

test('el error lleva un mensaje para la persona', async () => {
  await expect(openPdf(file(new Uint8Array()))).rejects.toThrow(messageFor('no-valido'))
})
