import { PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { expect, test } from 'vitest'
import { type EncryptedSample, encryptedSample } from '../../tests/fixtures/encrypted'
import { file } from '../../tests/fixtures/make'
import { openPdf, savePdf } from './pdf'

const bytesOf = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'))
const base: EncryptedSample = { method: 'AES-128', title: 'Título (1', texts: ['1) Resumen', 'Carpeta C:\\'], password: bytesOf('abc') }

/** Lo que enseña un lector distinto de pdf-lib. */
async function read(bytes: Uint8Array, password?: string) {
  const task = getDocument({ data: bytes.slice(), password, verbosity: 0 })
  const doc = await task.promise
  const page = await doc.getPage(1)
  const { info, metadata } = await doc.getMetadata()
  const result = {
    page: (await page.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join(''),
    index: (await doc.getOutline())?.map((entry) => entry.title),
    notes: (await page.getAnnotations()).map((note) => note.contentsObj?.str),
    title: (info as { Title?: string }).Title,
    xmp: (metadata as unknown as { getRaw(): string } | null)?.getRaw(),
  }
  await task.destroy()
  return result
}

const unlock = async (sample: EncryptedSample, password = 'abc') =>
  savePdf(await openPdf({ ...file(encryptedSample(sample)), password }))

const methods = ['RC4-128', 'AES-128', 'AES-256-R5'] as const
const texts: [string, string][] = [
  ['1) Resumen', '2) Anexo'],
  ['Nota (sin cerrar', 'Fin\\'],
  ['C:\\temp\\nuevo', 'Ver (anexo)\r\nfin'],
]

test.each(methods.flatMap((method) => [false, true].map((xrefStream) => ({ method, xrefStream }))))(
  'conserva índice, notas, título y XMP con $method, índice moderno: $xrefStream',
  async (kind) => {
    for (const pair of texts) {
      const sample = { ...base, ...kind, texts: pair }
      const before = await read(encryptedSample(sample), 'abc')
      // La muestra está bien hecha: otro lector la entiende.
      expect(before).toMatchObject({ page: 'Hola', index: [pair[0]], title: 'Título (1' })
      expect(before.xmp).toContain('datos')
      expect(await read(await unlock(sample))).toEqual(before)
    }
  },
)

test.each(['AES-128', 'AES-256-R5'] as const)('no descifra los datos XMP que van en claro, con %s', async (method) => {
  expect((await read(await unlock({ ...base, method, clearMetadata: true }))).xmp).toContain('datos')
})

test('acepta las contraseñas como las escriben los programas antiguos', async () => {
  const utf8 = new TextEncoder().encode('ñandú')
  expect((await read(await unlock({ ...base, method: 'AES-256-R5', password: utf8 }, 'ñandú'))).page).toBe('Hola')
  // Los móviles y los Mac pueden mandar la tilde separada de su letra.
  expect((await read(await unlock({ ...base, method: 'AES-256-R5', password: utf8 }, 'ñandú'.normalize('NFD')))).page).toBe('Hola')
  expect((await read(await unlock({ ...base, password: bytesOf('ñ\xa0\x8d') }, 'ñ€“'))).page).toBe('Hola')
  await expect(unlock(base, 'ñ€')).rejects.toMatchObject({ code: 'contrasena' })
})

test('abre los que describen mal su cifrado', async () => {
  expect((await read(await unlock({ ...base, noId: true }))).page).toBe('Hola')
  expect((await read(await unlock({ ...base, method: 'RC4-128', lengthInBytes: true }))).page).toBe('Hola')
  await expect(unlock({ ...base, cfm: 'AESV9' })).rejects.toMatchObject({ code: 'cifrado' })
})

test('respeta el cifrado propio de un contenido, o que no lo tenga', async () => {
  for (const ownMethod of ['Identity', 'StdCF'] as const) {
    const bytes = await unlock({ ...base, ownMethod })
    expect((await read(bytes)).page).toBe('Hola')
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('/Crypt')
  }
})

test('no pierde el último byte si el tamaño está apuntado en otro objeto', async () => {
  // Como LibreOffice: el contenido acaba en un salto de línea que sí es suyo.
  const doc = await PDFDocument.create()
  const contents = bytesOf('BT /F1 12 Tf (x) Tj ET\r')
  doc.addPage().node.set(PDFName.of('Contents'), doc.context.register(PDFRawStream.of(doc.context.obj({}), contents)))
  const plain = Buffer.from(await doc.save({ useObjectStreams: false })).toString('latin1')
  for (const [value, length] of [['90 0 R', contents.length], ['90 0 R', 5], ['91 0 R', 1]] as const) {
    const sample = plain.replace(`/Length ${contents.length}`, `/Length ${value}`).replace('xref\n', `90 0 obj\n${length}\nendobj\nxref\n`)
    const stream = (await openPdf(file(bytesOf(sample)))).getPage(0).node.lookup(PDFName.of('Contents'))
    const text = Buffer.from((stream as PDFRawStream).contents).toString('latin1')
    // Si lo apuntado no vale, se sigue buscando el final a ojo.
    expect(text).toBe(length === contents.length ? 'BT /F1 12 Tf (x) Tj ET\r' : 'BT /F1 12 Tf (x) Tj ET')
  }
})
