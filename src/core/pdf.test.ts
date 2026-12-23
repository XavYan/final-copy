import { deflateSync } from 'node:zlib'
import { decodePDFRawStream, type PDFArray, PDFDocument, PDFName, PDFNumber, PDFRawStream } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { file, makePdf } from '../../tests/fixtures/make'
import { isMemoryError, messageFor } from './errors'
import { inspectPdf, isProtected, openPdf, savePdf } from './pdf'

test('cuenta las páginas de un PDF normal', async () => {
  expect(await inspectPdf(file(await makePdf({ pages: 3 })))).toEqual({
    needsPassword: false,
    pageCount: 3,
    pageSizes: [[300, 400], [300, 400], [300, 400]],
  })
})

test('avisa de que hace falta la contraseña de apertura', async () => {
  expect(await inspectPdf(file(await makePdf({ pages: 1, userPassword: 'abc' })))).toEqual({
    pageCount: 0,
    pageSizes: [],
    needsPassword: true,
  })
})

test('un PDF que solo tiene restricciones se abre sin pedir nada', async () => {
  const restringido = file(await makePdf({ pages: 2, ownerPassword: 'x' }))
  expect(await inspectPdf(restringido)).toMatchObject({ pageCount: 2, needsPassword: false })
  expect((await openPdf({ ...restringido, password: 'da igual' })).getPageCount()).toBe(2)
})

test('distingue la contraseña correcta de la incorrecta', async () => {
  const protegido = file(await makePdf({ pages: 2, userPassword: 'abc' }))
  await expect(openPdf(protegido)).rejects.toMatchObject({ code: 'contrasena' })
  await expect(openPdf({ ...protegido, password: 'mala' })).rejects.toMatchObject({ code: 'contrasena' })
  await expect(inspectPdf({ ...protegido, password: 'mala' })).rejects.toMatchObject({ code: 'contrasena' })
  expect(await inspectPdf({ ...protegido, password: 'abc' })).toMatchObject({ pageCount: 2, needsPassword: false })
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

/** Tres páginas con veinte líneas cada una, con cada objeto a la vista en el archivo. */
async function plainPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let n = 1; n <= 3; n++) {
    const page = doc.addPage([300, 400])
    for (let i = 0; i < 20; i++) page.drawText(`Hoja ${n} línea ${i}`, { x: 20, y: 380 - i * 18, size: 12 })
  }
  return doc.save({ useObjectStreams: false })
}

const toText = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1')
const toBytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0))

/** Borra con espacios el objeto que coincide, sin mover el resto del archivo. */
function erase(pdf: Uint8Array, object: RegExp): Uint8Array {
  const text = toText(pdf)
  expect(text).toMatch(object)
  return toBytes(text.replace(object, (found) => ' '.repeat(found.length)))
}

function lines(doc: PDFDocument): number[] {
  return doc.getPages().map((page) => {
    const contents = page.node.lookup(PDFName.of('Contents')) as PDFArray
    const code = contents.asArray().map((_, i) => decodePDFRawStream(contents.lookup(i, PDFRawStream)).decode())
    return code.map(toText).join('').match(/Tj/g)?.length ?? 0
  })
}

test('un PDF cortado nunca se abre con menos contenido del que tenía', async () => {
  const pdf = await plainPdf()
  await expect(openPdf(file(pdf.slice(0, 200)))).rejects.toMatchObject({ code: 'danado' })
  let abiertos = 0
  for (let length = 200; length < pdf.length; length += 3) {
    const cortado = await openPdf(file(pdf.slice(0, length))).catch((error) => {
      expect(error).toMatchObject({ code: 'danado' })
      return null
    })
    if (!cortado) continue
    abiertos++
    expect(lines(cortado)).toEqual([20, 20, 20])
  }
  // Si solo falta el índice del final, el documento sí se recupera.
  expect(abiertos).toBeGreaterThan(0)
})

test('rechaza un PDF entero al que le falta una página', async () => {
  const roto = erase(await plainPdf(), /\d+ 0 obj\s*<<\s*\/Type \/Page\s[^]*?endobj/)
  await expect(openPdf(file(roto))).rejects.toMatchObject({ code: 'danado' })
})

test('rechaza un PDF entero al que le falta el contenido de una página', async () => {
  const roto = erase(await plainPdf(), /\d+ 0 obj\s*<<\s*\/Filter[^]*?endobj/)
  await expect(openPdf(file(roto))).rejects.toMatchObject({ code: 'danado' })
})

test('rechaza un PDF con el contenido de una página estropeado', async () => {
  const pdf = await plainPdf()
  const start = toText(pdf).indexOf('stream\n') + 7
  const length = toText(pdf).indexOf('\nendstream') - start
  for (let at = 0; at < length; at += 5) {
    for (const value of [0, 32]) {
      const roto = pdf.slice().fill(value, start + at, start + Math.min(at + 33, length))
      await expect(openPdf(file(roto))).rejects.toMatchObject({ code: 'danado' })
    }
  }
})

test('rechaza también el contenido estropeado cuando lleva dos compresiones', async () => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 400])
  const text = Array.from({ length: 20 }, (_, i) => `BT /F1 12 Tf 20 ${380 - i * 18} Td (Línea ${i}) Tj ET`).join('\n')
  const data = toBytes([...deflateSync(text)].map((byte) => byte.toString(16).padStart(2, '0')).join('') + '>')
  const dict = doc.context.obj({ Filter: ['ASCIIHexDecode', 'FlateDecode'], Length: data.length })
  page.node.set(PDFName.of('Contents'), doc.context.register(PDFRawStream.of(dict, data)))
  const pdf = await doc.save({ useObjectStreams: false })
  expect((await openPdf(file(pdf))).getPageCount()).toBe(1)
  const start = toText(pdf).indexOf('stream\n') + 7
  for (let at = 0; at + 34 < data.length; at += 7) {
    for (const value of [32, 48]) {
      const roto = pdf.slice().fill(value, start + at, start + at + 33)
      await expect(openPdf(file(roto))).rejects.toMatchObject({ code: 'danado' })
    }
  }
})

test('acepta una página con el contenido vacío aunque diga estar comprimido', async () => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 400])
  const vacio = PDFRawStream.of(doc.context.obj({ Filter: 'FlateDecode', Length: 0 }), new Uint8Array())
  page.node.set(PDFName.of('Contents'), doc.context.register(vacio))
  expect((await openPdf(file(await doc.save()))).getPageCount()).toBe(1)
})

test('rechaza un PDF cortado al que le falta un tipo de letra', async () => {
  const sinLetra = toText(erase(await plainPdf(), /\d+ 0 obj\s*<<\s*\/Type \/Font\s[^]*?endobj/))
  // Con el final intacto se abre: la norma permite referencias vacías. Cortado, no.
  expect((await openPdf(file(toBytes(sinLetra + ' '.repeat(2000))))).getPageCount()).toBe(3)
  const cortado = toBytes(sinLetra.slice(0, sinLetra.lastIndexOf('xref\n0')))
  await expect(openPdf(file(cortado))).rejects.toMatchObject({ code: 'danado' })
  // La marca de fin de un PDF adjunto no hace pasar por entero el archivo cortado.
  const conAdjunto = cortado.slice()
  conAdjunto.set(toBytes('\n%%EOF\nendstream'), toText(cortado).search(/ {40}/) + 5)
  await expect(openPdf(file(conAdjunto))).rejects.toMatchObject({ code: 'danado' })
})

test('rechaza una ampliación del documento que se quedó a medias', async () => {
  const pdf = await plainPdf()
  const doc = await PDFDocument.load(pdf, { forIncrementalUpdate: true })
  doc.addPage([300, 400]).drawText('Hoja 4')
  const ampliado = await doc.save({ useObjectStreams: false })
  expect((await openPdf(file(ampliado))).getPageCount()).toBe(4)
  for (const extra of [10, 60, 200]) {
    await expect(openPdf(file(ampliado.slice(0, pdf.length + extra)))).rejects.toMatchObject({ code: 'danado' })
  }
})

test('reconoce los avisos de falta de memoria', () => {
  expect(isMemoryError(new RangeError('Array buffer allocation failed'))).toBe(true)
  expect(isMemoryError(new Error('Out of memory'))).toBe(true)
  expect(isMemoryError(new RangeError('Maximum call stack size exceeded'))).toBe(false)
})

test('el error lleva un mensaje para la persona', async () => {
  await expect(openPdf(file(new Uint8Array()))).rejects.toThrow(messageFor('no-valido'))
})

test('da las medidas de cada página tal como se ve', async () => {
  const visible = async (more: object, change = (_: PDFDocument) => {}) => {
    const doc = await PDFDocument.load(await makePdf({ pages: 1, size: [595, 842], ...more }))
    change(doc)
    return (await inspectPdf(file(await doc.save()))).pageSizes
  }
  expect(await visible({})).toEqual([[595, 842]])
  expect(await visible({ rotate: 90 })).toEqual([[842, 595]])
  expect(await visible({ rotate: -90 })).toEqual([[842, 595]])
  expect(await visible({ rotate: 180 })).toEqual([[595, 842]])
  expect(await visible({}, (doc) => doc.getPage(0).setCropBox(0, 0, 500, 200))).toEqual([[500, 200]])
  // El recorte puede salirse de la página, y entonces solo se ve la parte común.
  expect(await visible({}, (doc) => doc.getPage(0).setCropBox(0, 0, 1000, 500))).toEqual([[595, 500]])
  expect(await visible({}, (doc) => doc.getPage(0).setCropBox(300, 0, 600, 400))).toEqual([[295, 400]])
  expect(await visible({}, (doc) => doc.getPage(0).setCropBox(900, 0, 600, 400))).toEqual([[595, 842]])
  // El giro puede estar escrito para todo el documento, y las medidas pueden faltar.
  expect(await visible({}, (doc) => doc.catalog.Pages().set(PDFName.of('Rotate'), PDFNumber.of(450)))).toEqual([[842, 595]])
  expect(await visible({}, (doc) => doc.getPage(0).node.delete(PDFName.of('MediaBox')))).toEqual([[612, 792]])
})

test('sabe si un PDF está protegido, aunque se abra sin contraseña', async () => {
  expect(await isProtected(file(await makePdf({ pages: 1 })))).toBe(false)
  expect(await isProtected(file(await makePdf({ pages: 1, userPassword: 'abc' })))).toBe(true)
  expect(await isProtected(file(await makePdf({ pages: 1, ownerPassword: 'x' })))).toBe(true)
})

test('explica que no sabe abrir los protegidos con un certificado', async () => {
  const pdf = toText(await makePdf({ pages: 1, userPassword: 'abc' }))
  expect(pdf).toContain('/Filter /Standard')
  const conCertificado = file(toBytes(pdf.replace('/Filter /Standard', '/Filter /Adobe.PubSec')))
  await expect(openPdf(conCertificado)).rejects.toMatchObject({ code: 'cifrado' })
  await expect(inspectPdf(conCertificado)).rejects.toMatchObject({ code: 'cifrado' })
})
