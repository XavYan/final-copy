import { PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { cut, erase, mendable, mendablePlain, pageTexts, sample } from '../../tests/fixtures/damage'
import { file, makePdf } from '../../tests/fixtures/make'
import { textOf } from '../../tests/fixtures/read'
import { run } from '../tools/reparar-pdf/run'
import { bytesOf, latin1 } from './bytes'
import { openPdf, savePdf } from './pdf'
import { repairPdf } from './repair'

const repair = async (bytes: Uint8Array, password?: string) => {
  const result = await repairPdf({ ...file(bytes), password })
  const out = await savePdf(result.doc)
  // Lo reparado pasa siempre la comprobación estricta.
  await openPdf(file(out))
  return { ...result, out, texts: await textOf(out) }
}
const start = (...files: Parameters<typeof run>[0]) => run(files, {}, { signal: new AbortController().signal, progress() {} })

const plain = await sample()
const packed = await sample({ compressed: true })

test.each([
  ...Object.entries({ ...mendable, ...mendablePlain }).map(([name, damage]) => [name, damage(plain)] as const),
  ...Object.entries(mendable).map(([name, damage]) => [`${name}, comprimido`, damage(packed)] as const),
])('recupera todo: %s', async (_, bytes) => {
  const { texts, damaged, incomplete, expected } = await repair(bytes)
  expect(texts).toEqual(pageTexts)
  expect({ damaged, incomplete }).toEqual({ damaged: true, incomplete: [] })
  expect([6, null]).toContain(expected)
})

test('un PDF sano no se da por dañado', async () => {
  for (const bytes of [plain, packed, await makePdf({ pages: 1, formValue: 'hola' })]) {
    expect(await repair(bytes)).toMatchObject({ damaged: false, incomplete: [] })
  }
  const { files, warnings } = await start(file(plain, 'informe.pdf'))
  expect(files.map(({ name }) => name)).toEqual(['informe_reparado.pdf'])
  expect(warnings).toEqual(['No se han encontrado daños en informe.pdf. Se ha reconstruido igualmente.'])
})

test('de un PDF cortado saca lo que queda y dice cuánto falta', async () => {
  // Con las páginas repartidas por el archivo, como las guardan casi todos los programas.
  const objects = latin1(plain).split(/(?=^\d+ 0 obj$)/m)
  const isPage = (text: string) => text.includes('/Type /Page\n')
  const streams = objects.filter((text) => /^\d+ 0 obj\n<<[^]*?>>\nstream/.test(text))
  const pages = objects.filter(isPage)
  const rest = objects.slice(1, -1).filter((text) => !pages.includes(text) && !streams.includes(text))
  const last = objects.at(-1)!
  const tail = last.slice(last.indexOf('xref'))
  const all = [objects[0], ...rest, ...pages.flatMap((page, i) => [page, streams[i]]), last.slice(0, last.indexOf('xref')), tail].join('')
  const middle = all.indexOf(pages[3]!)
  const cutFile = bytesOf(all.slice(0, middle + 10))
  const { texts, incomplete, expected } = await repair(cutFile)
  expect(texts).toEqual(pageTexts.slice(0, 3))
  expect({ incomplete, expected }).toEqual({ incomplete: [], expected: 6 })
  expect((await start(file(cutFile, 'informe.pdf'))).warnings).toEqual(['Se han recuperado 3 de las 6 páginas de informe.pdf.'])

  // Si el corte cae dentro de un contenido, se aprovecha lo que haya antes.
  const inside = await repair(bytesOf(all.slice(0, middle - 200)))
  expect(inside.texts).toEqual(pageTexts.slice(0, 3))
  expect(inside.incomplete).toEqual([3])
})

test.each([0.1, 0.3, 0.6, 0.9, 0.99])('un corte en cualquier sitio nunca da un resultado que parezca entero: %d', async (part) => {
  for (const bytes of [plain, packed]) {
    const result = await repair(cut(bytes, part)).catch((error) => error)
    if (result.code) expect(result.code).toBe('irreparable')
    else if (result.texts.join() !== pageTexts.join()) expect(result.expected === null || result.texts.length < 6 || result.incomplete.length > 0).toBe(true)
  }
})

test('dice a qué página le falta contenido', async () => {
  let n = 0
  const text = latin1(plain).replace(/\d+ 0 obj\n<<[^>]*>>\nstream[^]*?endobj/g, (found) => (++n === 2 ? ' '.repeat(found.length) : found))
  const { files, warnings } = await start(file(bytesOf(text), 'informe.pdf'))
  expect(warnings).toEqual(['A la página 2 de informe.pdf le falta contenido que no se ha podido recuperar.'])
  expect(await textOf(files[0]!.bytes)).toEqual(pageTexts.map((page, i) => (i === 1 ? '' : page)))
  // Lo mismo si está, pero solo se lee en parte.
  n = 0
  const half = latin1(plain).replace(/>>\nstream\n[^]{150}/g, (found) => (++n === 2 ? `${found.slice(0, -60)}${'x'.repeat(60)}` : found))
  expect(await repair(bytesOf(half))).toMatchObject({ incomplete: [2], expected: 6 })
})

test('una letra perdida también cuenta', async () => {
  const { incomplete } = await repair(erase(plain, /\d+ 0 obj\n<<[^>]*\/BaseFont[^>]*>>\nendobj/))
  expect(incomplete).toEqual([1, 2, 3, 4, 5, 6])
})

test('conserva el índice y el formulario aunque se pierda el catálogo', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 2, formValue: 'hola' }))
  const item = doc.context.register(doc.context.obj({ Title: PDFString.of('Capítulo'), Dest: [doc.getPage(1).ref, 'Fit'] }))
  doc.catalog.set(PDFName.of('Outlines'), doc.context.register(doc.context.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 })))
  const bytes = await doc.save({ useObjectStreams: false })
  const { doc: mended } = await repair(erase(bytes, /\d+ 0 obj\n<<[^>]*\/Type \/Catalog[^>]*>>\nendobj/))
  expect(mended.catalog.has(PDFName.of('Outlines'))).toBe(true)
  expect(mended.getForm().getTextField('campo').getText()).toBe('hola')
})

test('abre con su contraseña uno protegido y dañado', async () => {
  const locked = await makePdf({ pages: 2, userPassword: 'abc' })
  const { texts, damaged } = await repair(mendable['startxref equivocado']!(locked), 'abc')
  expect({ texts, damaged }).toEqual({ texts: ['Página 1', 'Página 2'], damaged: true })
  await expect(repairPdf(file(locked))).rejects.toMatchObject({ code: 'contrasena' })
})

test.each([0.5, 0.8, 0.95])('de uno cifrado y cortado no entrega páginas en blanco: %d', async (part) => {
  const locked = await makePdf({ pages: 6, userPassword: 'abc' })
  await expect(repairPdf(file(cut(locked, part)))).rejects.toMatchObject({ code: 'irreparable' })
})

test('lo que no es un PDF no tiene arreglo, y no impide entregar los demás', async () => {
  const garbage = file(bytesOf('%PDF-1.7\nhola 1 0 obj'), 'basura.pdf')
  await expect(repairPdf(garbage)).rejects.toMatchObject({ code: 'irreparable' })
  await expect(start(garbage)).rejects.toMatchObject({ code: 'irreparable' })
  const { files, warnings } = await start(garbage, file(plain, 'a.pdf'))
  expect(files.map(({ name }) => name)).toEqual(['a_reparado.pdf'])
  expect(warnings[0]).toBe('basura.pdf no está en el resultado: no se ha podido recuperar ninguna página.')
})
