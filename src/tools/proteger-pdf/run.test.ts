import { PDFDocument, PDFHexString, PDFInvalidObject, PDFName, PDFRawStream, PDFRef, PDFString } from '@cantoo/pdf-lib'
import { PermissionFlag } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { expect, test } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { permissionsOf, textOf } from '../../../tests/fixtures/read'
import { bytesOf, latin1 } from '../../core/bytes'
import { isProtected, openPdf } from '../../core/pdf'
import type { InputFile } from '../../core/types'
import { type ProtectOptions, protegerPdf } from './index'
import { run } from './run'

const none = { print: false, copy: false, edit: false }
const all = { print: true, copy: true, edit: true }
const base: ProtectOptions = { open: 'abc', openAgain: 'abc', owner: '', ownerAgain: '', forbid: none }
const restricted: ProtectOptions = { ...base, owner: 'jefe', ownerAgain: 'jefe', forbid: all }

const protect = (files: InputFile[], options: Partial<ProtectOptions> = {}) =>
  run(files, { ...base, ...options }, { signal: new AbortController().signal, progress() {} })

test.each<[string | null, Partial<ProtectOptions>]>([
  [null, base],
  [null, restricted],
  [null, { ...restricted, open: '', openAgain: '' }],
  // Sin restricciones no cuenta lo que hubiera escrito en la de permisos.
  [null, { ...base, owner: 'a', ownerAgain: 'b' }],
  [null, { open: 'ñandú€ ·¿?', openAgain: 'ñandú€ ·¿?' }],
  [null, { open: 'a'.repeat(127), openAgain: 'a'.repeat(127) }],
  ['Escribe una contraseña de apertura o elige alguna restricción.', { open: '', openAgain: '' }],
  ['Las dos contraseñas de apertura no coinciden.', { ...restricted, openAgain: 'abd', owner: '' }],
  ['Escribe la contraseña de permisos.', { ...restricted, owner: '', ownerAgain: 'x' }],
  ['Las dos contraseñas de permisos no coinciden.', { ...restricted, ownerAgain: 'x' }],
  ['La contraseña de permisos tiene que ser distinta de la de apertura.', { ...restricted, owner: 'abc', ownerAgain: 'abc' }],
  ['La contraseña es demasiado larga.', { open: 'ñ'.repeat(64), openAgain: 'ñ'.repeat(64) }],
  ['La contraseña es demasiado larga.', { ...restricted, owner: 'a'.repeat(128), ownerAgain: 'a'.repeat(128) }],
  ['La contraseña lleva un símbolo que falla en algunos lectores, como ª, º o ´. Quítalo.', { open: '1ª', openAgain: '1ª' }],
])('dice qué falta: %s', (message, options) => {
  expect(protegerPdf.validate({ ...base, ...options }, [])).toBe(message)
})

test('conserva lo escrito al cambiar los archivos, pero no al empezar de cero', () => {
  expect(protegerPdf.adapt!(restricted, [file(new Uint8Array())])).toEqual(restricted)
  expect(protegerPdf.adapt!(restricted, [])).toEqual(protegerPdf.defaults([]))
})

test('el resultado solo se abre con la contraseña', async () => {
  const { files, warnings } = await protect([file(await makePdf({ pages: 2 }), 'nomina.pdf')], { open: 'ñandú€', openAgain: 'ñandú€' })
  const { name, mime, bytes } = files[0]!
  expect({ name, mime, warnings }).toEqual({ name: 'nomina_protegido.pdf', mime: 'application/pdf', warnings: [] })
  await expect(openPdf(file(bytes))).rejects.toMatchObject({ code: 'contrasena' })
  expect((await openPdf({ ...file(bytes), password: 'ñandú€' })).getPageCount()).toBe(2)
  expect(await textOf(bytes, 'ñandú€')).toEqual(['Página 1', 'Página 2'])
  expect(latin1(bytes)).toContain('/AESV3')
  expect((await permissionsOf(bytes, 'ñandú€'))).toContain(PermissionFlag.PRINT_HIGH_QUALITY)
})

test('cada restricción niega solo lo suyo', async () => {
  const { PRINT, PRINT_HIGH_QUALITY, COPY, COPY_FOR_ACCESSIBILITY, MODIFY_CONTENTS, MODIFY_ANNOTATIONS, FILL_INTERACTIVE_FORMS, ASSEMBLE } = PermissionFlag
  const input = file(await makePdf({ pages: 1 }))
  const allowed = async (forbid: ProtectOptions['forbid']) => {
    const { files } = await protect([input], { ...restricted, open: '', openAgain: '', forbid })
    // Se abre sin contraseña.
    expect((await openPdf(file(files[0]!.bytes))).getPageCount()).toBe(1)
    expect(await isProtected(file(files[0]!.bytes))).toBe(true)
    return (await permissionsOf(files[0]!.bytes))!.sort()
  }
  const print = [PRINT, PRINT_HIGH_QUALITY]
  const edit = [MODIFY_CONTENTS, MODIFY_ANNOTATIONS, FILL_INTERACTIVE_FORMS, ASSEMBLE]
  expect(await allowed({ ...none, print: true })).toEqual([COPY, COPY_FOR_ACCESSIBILITY, ...edit].sort())
  expect(await allowed({ ...none, copy: true })).toEqual([COPY_FOR_ACCESSIBILITY, ...print, ...edit].sort())
  expect(await allowed({ ...none, edit: true })).toEqual([COPY, COPY_FOR_ACCESSIBILITY, ...print].sort())
  expect(await allowed(all)).toEqual([COPY_FOR_ACCESSIBILITY])
})

test('sin restricciones no hace caso de la contraseña de permisos', async () => {
  const { files } = await protect([file(await makePdf({ pages: 1 }))], { owner: 'jefe', ownerAgain: 'otra' })
  await expect(openPdf({ ...file(files[0]!.bytes), password: 'jefe' })).rejects.toMatchObject({ code: 'contrasena' })
})

/** Un documento con textos en sitios que pdf-lib guarda sueltos. */
async function withLooseTexts(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 400])
  doc.setTitle('Título secreto')
  doc.catalog.set(PDFName.of('Lang'), PDFString.of('es-secreto'))
  doc.catalog.set(PDFName.of('URI'), doc.context.obj({ Base: PDFString.of('https://secreto.test/') }))
  page.node.set(PDFName.of('LastModified'), PDFString.of('D:20251111000000Z'))
  page.node.set(PDFName.of('Annots'), doc.context.obj([{ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 9, 9], Contents: PDFString.of('Nota \\(secreta\\)') }]))
  await doc.attach(bytesOf('datos'), 'adjunto.txt', { description: 'Adjunto secreto', modificationDate: new Date('2025-11-11T00:00:00Z') })
  doc.context.assign(PDFRef.of(900, 3), doc.context.obj({ Secreto: PDFString.of('generación') }))
  doc.catalog.set(PDFName.of('Suelto'), PDFRef.of(900, 3))
  return doc.save({ useObjectStreams: false })
}

test('no deja ningún texto a la vista, y todos se leen bien después', async () => {
  const input = await withLooseTexts()
  const { files } = await protect([file(input)])
  const raw = latin1(files[0]!.bytes)
  for (const text of ['es-secreto', 'secreto.test', '20251111', 'secreta', 'generaci']) {
    expect(latin1(input)).toContain(text)
    expect(raw).not.toContain(text)
  }
  const doc = await openPdf({ ...file(files[0]!.bytes), password: 'abc' })
  const text = (value: unknown) => (value as PDFString | PDFHexString).decodeText()
  expect(doc.getTitle()).toBe('Título secreto')
  expect(doc.getLanguage?.() ?? text(doc.catalog.lookup(PDFName.of('Lang')))).toBe('es-secreto')
  const note = (doc.getPage(0).node.Annots()!.lookup(0) as any).lookup(PDFName.of('Contents'))
  expect(text(note)).toBe('Nota (secreta)')
  expect(text((doc.catalog.lookup(PDFName.of('Suelto')) as any).lookup(PDFName.of('Secreto')))).toBe('generación')
})

test('no estropea una firma, que va sin cifrar, y avisa de que deja de valer', async () => {
  const doc = await PDFDocument.create()
  const page = doc.addPage()
  const signature = doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3], Name: PDFString.of('Ana'), Contents: PDFHexString.of('3082abcd') }))
  const field = doc.context.register(doc.context.obj({ FT: 'Sig', T: PDFString.of('Firma'), V: signature, Type: 'Annot', Subtype: 'Widget', Rect: [0, 0, 0, 0] }))
  page.node.set(PDFName.of('Annots'), doc.context.obj([field]))
  doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [field] }))
  const { files, warnings } = await protect([file(await doc.save(), 'contrato.pdf')])
  expect(warnings).toEqual(['La firma digital de contrato.pdf deja de ser válida.'])
  expect(latin1(files[0]!.bytes)).toContain('<3082abcd>')
  const out = await openPdf({ ...file(files[0]!.bytes), password: 'abc' })
  const dict = out.context.lookup(signature) as any
  expect(dict.get(PDFName.of('Contents')).toString()).toBe('<3082abcd>')
  expect(dict.get(PDFName.of('Name')).decodeText()).toBe('Ana')
})

test('no deja a la vista lo que no se ha podido leer', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 1 }))
  doc.context.register(PDFInvalidObject.of(bytesOf('<< /Roto (secreto')))
  const { files, warnings } = await protect([file(await doc.save({ useObjectStreams: false }), 'a.pdf')])
  expect(latin1(files[0]!.bytes)).not.toContain('Roto')
  expect(warnings).toEqual(['a.pdf tenía una parte ilegible, que no está en el resultado.'])
})

test('avisa si ya estaba protegido y pone la contraseña nueva', async () => {
  const input = { ...file(await makePdf({ pages: 1, userPassword: 'vieja' }), 'a.pdf'), password: 'vieja' }
  const { files, warnings } = await protect([input, file(await makePdf({ pages: 1 }), 'b.pdf')])
  expect(files.map(({ name }) => name)).toEqual(['a_protegido.pdf', 'b_protegido.pdf'])
  expect(warnings).toEqual(['a.pdf ya estaba protegido. En el resultado solo valen la contraseña y las restricciones nuevas.'])
  await expect(openPdf({ ...file(files[0]!.bytes), password: 'vieja' })).rejects.toMatchObject({ code: 'contrasena' })
  expect((await openPdf({ ...file(files[0]!.bytes), password: 'abc' })).getPageCount()).toBe(1)
})

const uri = 'http://www.aiim.org/pdfa/ns/id/'
const xmp = (attributes: string, elements: string) =>
  `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" ${attributes}><dc:title>Resolución nº 5</dc:title>${elements}</rdf:Description></rdf:RDF></x:xmpmeta>`

test.each([
  ['elementos', xmp(`xmlns:pdfaid="${uri}"`, '<pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>'), false],
  ['atributos, comprimido', xmp(`xmlns:pdfaid="${uri}" pdfaid:part="1" pdfaid:conformance='B'`, ''), true],
  ['nivel A y otro prefijo', xmp(`xmlns:a="${uri}"`, '<a:part>1</a:part>\n<a:conformance>A</a:conformance><a:corr/>'), false],
])('quita solo la marca de PDF/A: %s', async (_, xml, compressed) => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const data = new TextEncoder().encode(xml)
  const dict = { Type: 'Metadata', Subtype: 'XML' }
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(compressed ? doc.context.flateStream(data, dict) : doc.context.stream(data, dict)))
  const { files, warnings } = await protect([file(await doc.save(), 'oficio.pdf')])
  expect(warnings).toEqual(['oficio.pdf deja de cumplir la norma PDF/A, que no permite contraseñas.'])
  const out = await openPdf({ ...file(files[0]!.bytes), password: 'abc' })
  const after = new TextDecoder('utf-8', { ignoreBOM: true }).decode((out.catalog.lookup(PDFName.of('Metadata')) as PDFRawStream).contents)
  expect(after).toContain('<dc:title>Resolución nº 5</dc:title>')
  expect(after).toContain('begin="\ufeff"')
  expect(after).not.toMatch(/part|conformance|corr/)
})

test('cifra también el título y el autor escritos fuera de su sitio', async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  doc.setTitle('Secreto')
  const plain = latin1(await doc.save({ useObjectStreams: false })).replace(/\/Info \d+ 0 R/, '/Info << /Title (Muy secreto) >>')
  const { files } = await protect([file(bytesOf(plain))])
  expect(latin1(files[0]!.bytes)).not.toContain('Muy secreto')
  expect((await openPdf({ ...file(files[0]!.bytes), password: 'abc' })).getTitle()).toBe('Muy secreto')
})
