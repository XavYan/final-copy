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

test('avisa de que uno dañado pierde sus restricciones de uso', async () => {
  const limited = await makePdf({ pages: 2, ownerPassword: 'jefe' })
  const { warnings } = await start(file(mendable['startxref equivocado']!(limited), 'a.pdf'))
  expect(warnings).toEqual(['a.pdf estaba dañado y se ha reparado. Comprueba que está todo.', 'a.pdf tenía restricciones de uso y el resultado no las tiene.'])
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

const objectWith = (inside: string) => new RegExp(`\\d+ 0 obj\\n<<[^>]*${inside}[^>]*>>\\nendobj`)

/** Dos páginas con índice, un enlace y una imagen restada fila a fila. */
async function rich(): Promise<string> {
  const doc = await PDFDocument.load(await sample())
  const { context } = doc
  const item = context.register(context.obj({ Title: PDFString.of('Capitulo'), Dest: [doc.getPage(1).ref, 'Fit'] }))
  doc.catalog.set(PDFName.of('Outlines'), context.register(context.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 })))
  doc.getPage(1).node.set(PDFName.of('Annots'), context.obj([context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9] }))]))
  const settings = { Predictor: 15, Colors: 1, BitsPerComponent: 8, Columns: 64 }
  const rows = Uint8Array.from({ length: 65 * 64 }, (_, i) => (i % 65 === 0 ? 2 : i % 7))
  const image = context.flateStream(rows, { Type: 'XObject', Subtype: 'Image', Width: 64, Height: 64, BitsPerComponent: 8, ColorSpace: 'DeviceGray', DecodeParms: settings })
  doc.getPage(2).node.setXObject(PDFName.of('Foto'), context.register(image))
  return latin1(await doc.save({ useObjectStreams: false }))
}

test('avisa de lo que se pierde aunque el archivo parezca entero', async () => {
  const text = await rich()
  const warningsOf = async (bytes: Uint8Array) => (await start(file(bytes, 'a.pdf'))).warnings
  expect(await warningsOf(bytesOf(text))).toEqual(['No se han encontrado daños en a.pdf. Se ha reconstruido igualmente.'])
  const outside = 'a.pdf puede haber perdido algo que no está en las páginas, como el índice, los adjuntos, el formulario o las etiquetas.'
  // Un solo byte cambiado, un trozo a cero y el objeto entero borrado.
  const damages = [
    (found: string) => found.replace('<<', '(<'),
    (found: string) => found.replace(/<<\n[^]{12}/, (part) => `<<\n${'\0'.repeat(part.length - 3)}`),
    (found: string) => ' '.repeat(found.length),
  ]
  for (const damage of damages) {
    const broken = (inside: string) => warningsOf(bytesOf(text.replace(objectWith(inside), damage)))
    expect(await broken('/Title')).toEqual([outside])
    expect(await broken('/Subtype /Link')).toEqual(['A la página 2 de a.pdf le falta contenido que no se ha podido recuperar.'])
    expect(await broken('/BaseFont')).toEqual(['A las páginas 1-6 de a.pdf les falta contenido que no se ha podido recuperar.'])
  }
  const image = await repair(bytesOf(text.replace('/Predictor 15', '/Predictor (5').replace('/Subtype /Image', '/Subtype (Image')))
  expect(image.incomplete).toEqual([3])
})

test('una imagen que solo se lee en parte sigue diciendo cómo van sus filas', async () => {
  const text = await rich()
  const at = text.indexOf('stream\n', text.indexOf('/Subtype /Image')) + 7
  const { doc, incomplete } = await repair(bytesOf(`${text.slice(0, at + 40)}${'\xff'.repeat(4)}${text.slice(at + 44)}`))
  expect(incomplete).toEqual([3])
  expect(latin1(await savePdf(doc))).toContain('/Predictor 15')
})

test('un contenido vacío no es un daño, y una referencia a algo borrado tampoco', async () => {
  const doc = await PDFDocument.create()
  const page = doc.addPage()
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(new Uint8Array(), { Filter: 'FlateDecode' })))
  page.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.nextRef()]))
  const bytes = await doc.save({ useObjectStreams: false })
  expect(await repair(bytes)).toMatchObject({ damaged: false, incomplete: [], outside: false })
  expect(await repair(mendable['startxref equivocado']!(bytes))).toMatchObject({ damaged: true, incomplete: [], outside: false })
})

test('dice que faltan los últimos cambios si el corte cae en ellos', async () => {
  const later = `${latin1(plain)}\n900 0 obj\n<< /Nuevo true >>\nendobj\n901 0 obj\n<< /Cor`
  expect((await start(file(bytesOf(later), 'a.pdf'))).warnings).toEqual(['a.pdf está incompleto, y puede que falten sus últimos cambios.'])
})

test('no pierde las páginas repetidas, y dice cuándo no sabe el orden', async () => {
  const doc = await PDFDocument.load(plain)
  const kids = doc.catalog.Pages().Kids()
  kids.push(kids.get(0))
  doc.catalog.Pages().set(PDFName.of('Count'), doc.context.obj(7))
  const bytes = await doc.save({ useObjectStreams: false })
  const result = await repair(mendable['startxref equivocado']!(bytes))
  expect(result.texts).toEqual([...pageTexts, 'Página 1'])
  expect(result.unsorted).toBe(false)
  const listless = await repair(bytesOf(latin1(plain).replace('/Kids', '/Kidz')))
  expect(listless.texts).toEqual(pageTexts)
  expect(listless.unsorted).toBe(true)
})

test('desconfía de los objetos de un grupo comprimido estropeado', async () => {
  // Un índice en un grupo aparte, con un byte cambiado en mitad de sus datos.
  const doc = await PDFDocument.load(await sample())
  const items = Array.from({ length: 60 }, (_, i) => doc.context.register(doc.context.obj({ Title: PDFString.of(`Capitulo ${i * 7919}`), Dest: [doc.getPage(0).ref, 'Fit'] })))
  doc.catalog.set(PDFName.of('Outlines'), doc.context.obj({ Type: 'Outlines', First: items[0], Last: items[59], Count: 60, Todos: items }))
  const text = latin1(await doc.save())
  const groups = [...text.matchAll(/\/Type \/ObjStm[^]*?stream\n/g)]
  const last = groups.at(-1)!
  expect(await repair(bytesOf(text))).toMatchObject({ damaged: false })
  for (const offset of [60, 90, 120, 150]) {
    const at = last.index + last[0].length + offset
    const bytes = bytesOf(text)
    bytes[at] = bytes[at]! ^ 4
    expect(await repair(bytes)).toMatchObject({ damaged: true, outside: true })
  }
})

test('nota que a una foto le faltan bytes aunque no lleve suma de control', async () => {
  const doc = await PDFDocument.create()
  const page = doc.addPage()
  const photo = doc.context.stream(new Uint8Array(500).fill(7), { Type: 'XObject', Subtype: 'Image', Filter: 'DCTDecode', Width: 9, Height: 9 })
  page.node.setXObject(PDFName.of('Foto'), doc.context.register(photo))
  const text = latin1(await doc.save({ useObjectStreams: false }))
  expect(await repair(bytesOf(text))).toMatchObject({ damaged: false })
  expect(await repair(bytesOf(text.replace('\x07'.repeat(64), '')))).toMatchObject({ damaged: true, incomplete: [1] })
})

test('recupera el título aunque se pierda el final del archivo', async () => {
  const doc = await PDFDocument.load(await sample())
  doc.setTitle('Informe')
  const { doc: mended } = await repair(mendablePlain['sin índice']!(await doc.save({ useObjectStreams: false })))
  expect(mended.getTitle()).toBe('Informe')
})

test('no da por buena la versión anterior de un formulario rellenado al final del archivo', async () => {
  for (const compressed of [true, false]) {
    const blank = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'sin rellenar' }))
    const doc = await PDFDocument.load(await blank.save({ useObjectStreams: compressed }), { forIncrementalUpdate: true })
    const field = doc.getForm().getTextField('campo')
    doc.context.snapshot!.markObjForSave(field.acroField.dict)
    field.setText('relleno')
    const text = latin1(await doc.save({ useObjectStreams: true }))
    const healthy = await repair(bytesOf(text))
    expect(healthy).toMatchObject({ damaged: false })
    expect(healthy.doc.getForm().getTextField('campo').getText()).toBe('relleno')
    const group = [...text.matchAll(/\/Type \/ObjStm[^]*?stream\n/g)].at(-1)!
    for (const offset of [4, 40, 80]) {
      const bytes = bytesOf(text)
      bytes[group.index + group[0].length + offset]! ^= 4
      expect(await repair(bytes)).toMatchObject({ damaged: true, outside: true })
    }
  }
})

test('no da por buena la versión de un grupo si la última, suelta, no se puede leer', async () => {
  const blank = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'sin rellenar' }))
  const doc = await PDFDocument.load(await blank.save({ useObjectStreams: true }), { forIncrementalUpdate: true })
  const field = doc.getForm().getTextField('campo')
  doc.context.snapshot!.markObjForSave(field.acroField.dict)
  field.setText('relleno')
  const text = latin1(await doc.save({ useObjectStreams: false }))
  expect(await repair(bytesOf(text))).toMatchObject({ damaged: false })
  const header = `\n${field.ref.objectNumber} 0 obj`
  const at = text.lastIndexOf(header)
  expect(at).toBeGreaterThan(0)
  const bytes = bytesOf(text)
  bytes[at + header.length - 3]! ^= 4
  expect(await repair(bytes)).toMatchObject({ damaged: true, outside: true })
})

test('un índice comprimido que no se puede leer cuenta como daño', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 2 }))
  const text = latin1(await doc.save({ useObjectStreams: true }))
  const index = /\/Type \/XRef[^]*?stream\n/.exec(text)!
  const bytes = bytesOf(text)
  bytes[index.index + index[0].length + 6]! ^= 4
  expect(await repair(bytes)).toMatchObject({ damaged: true, incomplete: [], outside: false })
})

test('un número estropeado que hace pasar un objeto por otro cuenta como daño', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 3 }))
  for (const compressed of [true, false]) {
    const text = latin1(await doc.save({ useObjectStreams: compressed }))
    // Los contenidos de las páginas 1 y 2 son los dos primeros.
    const contents = [...text.matchAll(/\n\d+ 0 obj\s*<<[^>]*>>\s*stream/g)].filter(([dict]) => !/ObjStm|XRef|Image|Font|Length1/.test(dict))
    const [first, last] = [contents[0]!, contents[1]!].map(([dict]) => /^\n\d+ 0 obj/.exec(dict)![0])
    expect(await repair(bytesOf(text.replace(last!, first!)))).toMatchObject({ damaged: true, incomplete: [1, 2] })
  }
})

test('si al archivo le faltan bytes en un punto, solo culpa a la página que los pierde', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 6 }))
  for (const compressed of [true, false]) {
    const text = latin1(await doc.save({ useObjectStreams: compressed }))
    const contents = [...text.matchAll(/\n\d+ 0 obj\s*<<[^>]*>>\s*stream\n/g)].filter(([dict]) => !/ObjStm|XRef|Image|Font|Length1/.test(dict))
    const at = contents[4]!.index + contents[4]![0].length + 20
    expect(await repair(bytesOf(text.slice(0, at) + text.slice(at + 1)))).toMatchObject({ damaged: true, incomplete: [5], outside: false })
    expect(await repair(bytesOf(`${text.slice(0, at)}xx${text.slice(at)}`))).toMatchObject({ damaged: true, incomplete: [5], outside: false })
  }
})

test('si falta el trozo con el último guardado, dice que pueden faltar los últimos cambios', async () => {
  const save = async (bytes: Uint8Array, value: string) => {
    const doc = await PDFDocument.load(bytes, { forIncrementalUpdate: true })
    const field = doc.getForm().getTextField('campo')
    doc.context.snapshot!.markObjForSave(field.acroField.dict)
    field.setText(value)
    return doc.save({ useObjectStreams: false })
  }
  const blank = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'sin rellenar' }))
  const once = await save(await blank.save({ useObjectStreams: false }), 'primero')
  const twice = latin1(await save(once, 'segundo'))
  expect(await repair(bytesOf(twice))).toMatchObject({ damaged: false })
  const index = twice.lastIndexOf('startxref')
  // Se lleva lo que se añadió con su índice, y deja el final.
  const cutOff = twice.slice(0, once.length) + twice.slice(index)
  expect(await repair(bytesOf(cutOff))).toMatchObject({ damaged: true, unfinished: true })
})

test('un corte a mitad del último guardado se nota aunque empiece con un comentario', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'primero' }), { forIncrementalUpdate: true })
  const field = doc.getForm().getTextField('campo')
  doc.context.snapshot!.markObjForSave(field.acroField.dict)
  field.setText('segundo')
  const text = latin1(await doc.save({ useObjectStreams: false }))
  const end = text.indexOf('%%EOF') + 5
  const bytes = bytesOf(`${text.slice(0, end)}\n% Escrito por otro programa\n${text.slice(end).trimStart().slice(0, 30)}`)
  await expect(openPdf(file(bytes))).rejects.toMatchObject({ code: 'danado' })
  expect(await repair(bytes)).toMatchObject({ damaged: true, unfinished: true })
})

test('si un hueco se lleva el índice de un guardado anterior, avisa', async () => {
  const save = async (bytes: Uint8Array, value: string) => {
    const doc = await PDFDocument.load(bytes, { forIncrementalUpdate: true })
    const field = doc.getForm().getTextField('campo')
    doc.context.snapshot!.markObjForSave(field.acroField.dict)
    field.setText(value)
    return latin1(await doc.save({ useObjectStreams: false }))
  }
  const blank = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'sin rellenar' }))
  const once = await save(await blank.save({ useObjectStreams: false }), 'primero')
  const twice = await save(bytesOf(once), 'segundo')
  const from = once.lastIndexOf('xref', once.lastIndexOf('startxref') - 1)
  const to = once.length + 40
  for (const hole of ['', '\0'.repeat(to - from)]) {
    expect(await repair(bytesOf(twice.slice(0, from) + hole + twice.slice(to)))).toMatchObject({ damaged: true, unfinished: true })
  }
})

test('si un hueco estropea el índice de un guardado anterior, avisa', async () => {
  for (const compressed of [true, false]) {
    const blank = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'primero' }))
    const once = await blank.save({ useObjectStreams: compressed })
    const doc = await PDFDocument.load(once, { forIncrementalUpdate: true })
    const field = doc.getForm().getTextField('campo')
    doc.context.snapshot!.markObjForSave(field.acroField.dict)
    field.setText('segundo')
    const twice = await doc.save({ useObjectStreams: compressed })
    const from = latin1(once).lastIndexOf('startxref') - 40
    expect(await repair(twice.slice().fill(0, from, once.length + 60))).toMatchObject({ damaged: true, unfinished: true })
  }
})
