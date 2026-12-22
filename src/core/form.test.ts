import {
  degrees,
  PDFArray,
  PDFBool,
  PDFDocument,
  type PDFForm,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFObject,
  type PDFPage,
  PDFRef,
  PDFString,
  rgb,
} from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { difference, pixelsOf, textOf } from '../../tests/fixtures/read'
import { flattenForm } from './form'

const name = PDFName.of

async function flatten(build: (form: PDFForm, page: PDFPage, doc: PDFDocument) => void, rotation = 0) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 300])
  page.setRotation(degrees(rotation))
  build(doc.getForm(), page, doc)
  const before = await doc.save({ updateFieldAppearances: false })
  const copy = await PDFDocument.load(before)
  const result = flattenForm(copy)
  const after = await copy.save()
  return { before, after, ...result }
}

function drawAllKinds(form: PDFForm, page: PDFPage) {
  const text = form.createTextField('texto')
  text.setText('Himar ñandú')
  text.addToPage(page, { x: 20, y: 200, width: 200, height: 30, borderWidth: 1, borderColor: rgb(0, 0, 1) })
  const vertical = form.createTextField('vertical')
  vertical.setText('vertical')
  vertical.addToPage(page, { x: 250, y: 50, width: 100, height: 24, rotate: degrees(90) })
  form.createCheckBox('no').addToPage(page, { x: 60, y: 150, width: 30, height: 30 })
  const yes = form.createCheckBox('si')
  yes.addToPage(page, { x: 20, y: 150, width: 30, height: 30 })
  yes.check()
  const options = form.createRadioGroup('opciones')
  options.addOptionToPage('a', page, { x: 100, y: 150, width: 30, height: 30 })
  options.addOptionToPage('b', page, { x: 140, y: 150, width: 30, height: 30 })
  options.select('b')
  const list = form.createDropdown('lista')
  list.setOptions(['uno', 'dos'])
  list.select('dos')
  list.addToPage(page, { x: 20, y: 100, width: 120, height: 25 })
}

test.each([0, 90])('la página se ve igual con todos los tipos de campo, girada %i grados', async (rotation) => {
  const { before, after, ...result } = await flatten((form, page) => {
    // Un dibujo que deja movido el sistema de coordenadas no debe mover los campos.
    const code = page.doc.context.stream('0.5 0 0 0.5 40 40 cm 1 0 0 rg 0 0 50 50 re f')
    page.node.set(name('Contents'), page.doc.context.register(code))
    drawAllKinds(form, page)
  }, rotation)
  expect(result).toEqual({ hadFields: true, incomplete: false })
  const original = await pixelsOf(before)
  expect(difference(original, await pixelsOf(after))).toBeLessThan(0.001)
  const { after: empty } = await flatten(() => {}, rotation)
  expect(difference(original, await pixelsOf(empty))).toBeGreaterThan(0.02)
  expect((await PDFDocument.load(after)).getForm().getFields()).toEqual([])
})

test('un documento sin campos se queda como está', async () => {
  expect(await flatten((_form, page) => page.drawText('Hola'))).toMatchObject({ hadFields: false, incomplete: false })
})

/** Un campo de texto con el dibujo «dibujado», para cambiarlo como lo haría otro programa. */
const textField = (change: (parts: { field: ReturnType<PDFForm['createTextField']>; form: PDFForm }) => void) =>
  flatten((form, page) => {
    const field = form.createTextField('campo')
    field.setText('dibujado')
    field.addToPage(page, { x: 20, y: 200, width: 200, height: 30 })
    change({ field, form })
  })
const widgetOf = (field: ReturnType<PDFForm['createTextField']>) => field.acroField.getWidgets()[0]!.dict
const askRedraw = (form: PDFForm) => form.acroForm.dict.set(name('NeedAppearances'), PDFBool.True)

test.each([2, 32])('un campo oculto (marca %i) sigue sin verse', async (flag) => {
  const { after } = await textField(({ field }) => widgetOf(field).set(name('F'), PDFNumber.of(flag)))
  expect(await textOf(after)).toEqual([''])
})

test('se dibuja el valor nuevo si el PDF pide redibujar sus campos', async () => {
  const { after, incomplete } = await textField(({ field, form }) => {
    field.acroField.dict.set(name('V'), PDFString.of('nuevo'))
    askRedraw(form)
  })
  expect(await textOf(after)).toEqual(['nuevo'])
  expect(incomplete).toBe(false)
})

test('una contraseña escrita no sale a la vista', async () => {
  const { after } = await textField(({ field, form }) => {
    field.enablePassword()
    field.acroField.dict.set(name('V'), PDFString.of('secreto'))
    askRedraw(form)
  })
  expect(await textOf(after)).toEqual(['*******'])
})

test('una lista muestra el texto de la opción y no su valor interno', async () => {
  const { after } = await flatten((form, page, doc) => {
    const list = form.createDropdown('pais')
    list.addToPage(page, { x: 20, y: 200, width: 200, height: 30 })
    const { dict } = list.acroField
    dict.set(name('Opt'), doc.context.obj([['ES', 'España'], ['FR', 'Francia']].map((o) => o.map((t) => PDFHexString.fromText(t)))))
    dict.set(name('V'), PDFString.of('ES'))
    askRedraw(form)
  })
  expect(await textOf(after)).toEqual(['España'])
})

test('con letras que no se pueden escribir, avisa y conserva el dibujo que hubiera', async () => {
  const conDibujo = await textField(({ field, form }) => {
    field.acroField.dict.set(name('V'), PDFHexString.fromText('Łódź'))
    askRedraw(form)
  })
  expect(conDibujo.incomplete).toBe(true)
  expect(await textOf(conDibujo.after)).toEqual(['dibujado'])
  const sinDibujo = await textField(({ field }) => {
    field.acroField.dict.set(name('V'), PDFHexString.fromText('Łódź'))
    widgetOf(field).delete(name('AP'))
  })
  expect(sinDibujo.incomplete).toBe(true)
})

test('un campo de un tipo desconocido se conserva tal como se ve, y si no se ve, avisa', async () => {
  const visto = await textField(({ field }) => field.acroField.dict.set(name('FT'), name('Raro')))
  expect(visto).toMatchObject({ incomplete: false })
  expect(await textOf(visto.after)).toEqual(['dibujado'])
  const noVisto = await textField(({ field }) => {
    field.acroField.dict.set(name('FT'), name('Raro'))
    widgetOf(field).delete(name('AP'))
  })
  expect(noVisto.incomplete).toBe(true)
  const sinMedidas = await textField(({ field }) => widgetOf(field).delete(name('Rect')))
  expect(sinMedidas.incomplete).toBe(true)
})

type Broken = [string, (doc: PDFDocument) => PDFObject]
const broken: Broken[] = [
  ['referencia vacía', () => PDFRef.of(999)],
  ['número', () => PDFNumber.of(5)],
  ['texto', () => PDFString.of('x')],
  ['diccionario suelto', (doc) => doc.context.obj({})],
  ['campo vacío', (doc) => doc.context.register(doc.context.obj({}))],
  ['campo sin tipo', (doc) => doc.context.register(doc.context.obj({ T: PDFString.of('x') }))],
  ['página', (doc) => doc.getPage(0).ref],
  ['grupo con un hijo sin tipo', (doc) => {
    const kid = doc.context.register(doc.context.obj({ T: PDFString.of('hijo') }))
    return doc.context.register(doc.context.obj({ T: PDFString.of('grupo'), Kids: [kid] }))
  }],
]

test.each(broken)('una entrada rota en la lista de campos no estorba: %s', async (_name, make) => {
  const { after, incomplete } = await textField(({ field, form }) => {
    form.acroForm.Fields()!.push(make(field.doc))
    field.acroField.dict.set(name('V'), PDFString.of('nuevo'))
    askRedraw(form)
  })
  expect(await textOf(after)).toEqual(['nuevo'])
  expect(incomplete).toBe(false)
})

test('un campo sin tipo, o una lista de campos ilegible, conservan su dibujo', async () => {
  const sinTipo = await textField(({ field }) => field.acroField.dict.delete(name('FT')))
  expect(await textOf(sinTipo.after)).toEqual(['dibujado'])
  const sinLista = await textField(({ field }) => field.doc.catalog.set(name('AcroForm'), PDFNumber.of(3)))
  expect(await textOf(sinLista.after)).toEqual(['dibujado'])
})

test('un hijo que hereda el tipo se dibuja aunque la lista lo nombre antes que a su padre', async () => {
  const { after } = await textField(({ field, form }) => {
    const { dict } = field.acroField
    const widget = dict.lookup(name('Kids'), PDFArray).get(0)
    dict.set(name('V'), PDFString.of('nuevo'))
    form.acroForm.dict.set(name('Fields'), field.doc.context.obj([widget, field.ref]))
    askRedraw(form)
  })
  expect(await textOf(after)).toEqual(['nuevo'])
})
