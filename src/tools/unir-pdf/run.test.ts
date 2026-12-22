import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
} from '@cantoo/pdf-lib'
import { expect, test, vi } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { textOf } from '../../../tests/fixtures/read'
import type { InputFile } from '../../core/types'
import { run } from './run'

const a = file(await makePdf({ pages: 2 }), 'a.pdf')
const b = file(await makePdf({ pages: 1 }), 'b.pdf')

async function join(files: InputFile[], order = files.map((f) => f.id)) {
  const progress = vi.fn()
  const result = await run(files, { order }, { signal: new AbortController().signal, progress })
  return { ...result, bytes: result.files[0]!.bytes, progress }
}

test('une los archivos en el orden elegido', async () => {
  const joined = await join([a, b])
  expect(joined.files).toHaveLength(1)
  expect(joined.files[0]).toMatchObject({ name: 'unido.pdf', mime: 'application/pdf' })
  expect(joined.warnings).toEqual([])
  expect(joined.progress.mock.calls).toEqual([[1, 2], [2, 2]])
  expect(await textOf(joined.bytes)).toEqual(['Página 1', 'Página 2', 'Página 1'])
  expect(await textOf((await join([a, b], [b.id, a.id])).bytes)).toEqual(['Página 1', 'Página 1', 'Página 2'])
})

test('cada página conserva su tamaño y su giro', async () => {
  const girado = file(await makePdf({ pages: 1, size: [200, 100], rotate: 90 }))
  const doc = await PDFDocument.load((await join([a, girado])).bytes)
  expect(doc.getPages().map((page) => [page.getSize(), page.getRotation().angle])).toEqual([
    [{ width: 300, height: 400 }, 0],
    [{ width: 300, height: 400 }, 0],
    [{ width: 200, height: 100 }, 90],
  ])
})

test('lo escrito en los formularios se sigue viendo, aunque los campos se llamen igual', async () => {
  const uno = file(await makePdf({ pages: 1, formValue: 'Himar' }), 'uno.pdf')
  const dos = file(await makePdf({ pages: 1, formValue: 'Ángela' }), 'dos.pdf')
  const joined = await join([uno, dos])
  const [first, second] = await textOf(joined.bytes)
  expect(first).toContain('Himar')
  expect(second).toContain('Ángela')
  expect(joined.warnings).toEqual([
    'Los campos rellenables de uno.pdf ahora son texto fijo.',
    'Los campos rellenables de dos.pdf ahora son texto fijo.',
  ])
})

test('avisa de que el resultado no tiene la contraseña del original', async () => {
  const protegido = { ...file(await makePdf({ pages: 1, userPassword: 'abc' }), 'protegido.pdf'), password: 'abc' }
  const joined = await join([protegido, b])
  expect(joined.warnings).toContain('protegido.pdf tenía contraseña y el resultado no la tiene.')
  expect(await textOf(joined.bytes)).toEqual(['Página 1', 'Página 1'])
})

/** Un PDF con un campo «campo», cambiado a mano como lo haría otro programa. */
async function withField(change: (field: PDFDict, widget: PDFDict, form: PDFDict) => void): Promise<InputFile> {
  const doc = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'dibujado' }))
  const form = doc.getForm()
  const { acroField } = form.getTextField('campo')
  change(acroField.dict, acroField.getWidgets()[0]!.dict, form.acroForm.dict)
  return file(await doc.save({ updateFieldAppearances: false }), 'campo.pdf')
}
const incomplete = 'Revisa campo.pdf: algún dato de sus campos no se ha podido mostrar entero.'

test('un campo oculto sigue sin verse', async () => {
  const joined = await join([await withField((_f, widget) => widget.set(PDFName.of('F'), PDFNumber.of(2))), b])
  expect((await textOf(joined.bytes))[0]).toBe('Página 1')
})

test('se dibuja el valor nuevo si el PDF pide redibujar sus campos', async () => {
  const pendiente = await withField((field, _w, form) => {
    field.set(PDFName.of('V'), PDFString.of('nuevo'))
    form.set(PDFName.of('NeedAppearances'), PDFBool.True)
  })
  const joined = await join([pendiente, b])
  expect((await textOf(joined.bytes))[0]).toBe('Página 1nuevo')
  expect(joined.warnings).not.toContain(incomplete)
})

test('avisa si un campo sin dibujar lleva letras que la fuente no tiene', async () => {
  const joined = await join([
    await withField((field, widget) => {
      field.set(PDFName.of('V'), PDFHexString.fromText('Łódź'))
      widget.delete(PDFName.of('AP'))
    }),
    b,
  ])
  expect(joined.warnings).toContain(incomplete)
})

test('un campo de un tipo desconocido se copia tal como se ve', async () => {
  const joined = await join([await withField((field) => field.set(PDFName.of('FT'), PDFName.of('Raro'))), b])
  expect((await textOf(joined.bytes))[0]).toBe('Página 1dibujado')
  const sinDibujo = await withField((field, widget) => {
    field.set(PDFName.of('FT'), PDFName.of('Raro'))
    widget.delete(PDFName.of('AP'))
  })
  expect((await join([sinDibujo, b])).warnings).toContain(incomplete)
})

test('el resultado no conserva campos ni pierde los enlaces', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 1, formValue: 'x' }))
  const link = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10] })
  doc.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray).push(doc.context.register(link))
  const page = (await PDFDocument.load((await join([file(await doc.save()), b])).bytes)).getPage(0)
  const annotations = page.node.lookup(PDFName.of('Annots'), PDFArray)
  expect(annotations.size()).toBe(1)
  expect(annotations.lookup(0, PDFDict).get(PDFName.of('Subtype'))).toBe(PDFName.of('Link'))
})

test('un archivo dañado detiene la unión y lo dice', async () => {
  await expect(join([a, file(a.bytes.slice(0, 300))])).rejects.toMatchObject({ code: 'danado' })
})
