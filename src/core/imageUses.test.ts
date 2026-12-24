import { PDFDocument, PDFName, type PDFPage, type PDFRef } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { bytesOf } from './bytes'
import { imageUses } from './imageUses'

/** Un documento con un dibujo mínimo por cada nombre, y páginas que los usan con el contenido dado. */
async function setUp(names: string[]) {
  const doc = await PDFDocument.create()
  const image = () => doc.context.register(doc.context.stream(new Uint8Array(1), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray' }))
  const images: Record<string, PDFRef> = Object.fromEntries(names.map((name) => [name, image()]))
  const addPage = (content: string | string[], more: Record<string, unknown> = {}): PDFPage => {
    const page = doc.addPage([500, 500])
    const parts = [content].flat().map((part) => doc.context.register(doc.context.flateStream(bytesOf(part))))
    page.node.set(PDFName.of('Contents'), doc.context.obj(parts))
    page.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: images, ...more } as never))
    return page
  }
  const form = (content: string, dict: Record<string, unknown>) =>
    doc.context.register(doc.context.flateStream(bytesOf(content), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 100], ...dict } as never))
  const sizeOf = (name: string) => {
    const size = imageUses(doc).get(images[name]!)
    return size && { width: Math.round(size.width * 1000) / 1000, height: Math.round(size.height * 1000) / 1000 }
  }
  return { doc, images, addPage, form, sizeOf }
}

test('si una imagen sale varias veces, cuenta la mayor', async () => {
  const { addPage, sizeOf } = await setUp(['Logo', 'SinUsar'])
  addPage('q 60 0 0 30 10 10 cm /Logo Do Q')
  addPage('q 300 0 0 150 10 10 cm /Logo Do Q q 20 0 0 10 0 0 cm /Logo Do Q')
  expect(sizeOf('Logo')).toEqual({ width: 300, height: 150 })
  expect(sizeOf('SinUsar')).toBeUndefined()
})

test('mide con la matriz, no con la caja que ocupa', async () => {
  const { addPage, sizeOf } = await setUp(['Girada', 'Inclinada'])
  addPage('q 0 200 -100 0 100 0 cm /Girada Do Q q .7071068 .7071068 -.7071068 .7071068 0 0 cm 80 0 0 40 0 0 cm /Inclinada Do Q')
  expect(sizeOf('Girada')).toEqual({ width: 200, height: 100 })
  expect(sizeOf('Inclinada')).toEqual({ width: 80, height: 40 })
})

test('sigue los dibujos que contienen imágenes, con sus medidas y recursos', async () => {
  const { doc, images, addPage, form, sizeOf } = await setUp(['Dentro', 'Prestada'])
  const inner = form('q 1 0 0 1 0 0 cm /Otra Do Q', { Matrix: [100, 0, 0, 100, 0, 0], Resources: { XObject: { Otra: images.Dentro! } } })
  const borrows = form('q 30 0 0 20 0 0 cm /Prestada Do Q', {})
  const page = addPage('q .5 0 0 .5 0 0 cm /Fm Do Q /Prestado Do')
  const list = page.node.Resources()!.lookup(PDFName.of('XObject')) as ReturnType<typeof doc.context.obj> & { set(key: PDFName, value: PDFRef): void }
  list.set(PDFName.of('Fm'), inner)
  list.set(PDFName.of('Prestado'), borrows)
  expect(sizeOf('Dentro')).toEqual({ width: 50, height: 50 })
  expect(sizeOf('Prestada')).toEqual({ width: 30, height: 20 })
})

test('no confunde los textos ni las imágenes escritas dentro con órdenes', async () => {
  const { addPage, sizeOf } = await setUp(['Im0'])
  const medida = { width: 80, height: 40 }
  for (const content of [
    'q 80 0 0 40 0 0 cm BT (\\) Q /Im0 Do) Tj ET /Im0 Do Q',
    'q 80 0 0 40 0 0 cm (uno (dos) Q) Tj <51> Tj % Q\n/Im0 Do Q',
    'q 80 0 0 40 0 0 cm /Span <</ActualText (Q) /N <51>>> BDC EMC /Im0 Do Q',
    'q 80 0 0 40 0 0 cm BI /W 2 /H 2 /BPC 8 /CS /G ID \xff EI \xff\xfe Q EI\n/Im0 Do Q',
    'Q q 80 0 0 40 0 0 cm /Im#30 Do Q',
  ]) {
    const each = await setUp(['Im0'])
    each.addPage(content)
    expect(each.sizeOf('Im0'), content).toEqual(medida)
  }
  // Los trozos de una página se juntan, y cada uno sigue donde lo dejó el anterior.
  addPage(['q 80 0 0 40 0 0', 'cm', '/Im0 Do Q'])
  expect(sizeOf('Im0')).toEqual(medida)
})

test('cuenta la unidad de la página y las notas', async () => {
  const { doc, images, addPage, form, sizeOf } = await setUp(['Plano', 'Sello'])
  const page = addPage('q 100 0 0 50 0 0 cm /Plano Do Q')
  page.node.set(PDFName.of('UserUnit'), doc.context.obj(2))
  const drawing = form('q 100 0 0 100 0 0 cm /Im Do Q', { Resources: { XObject: { Im: images.Sello! } } })
  addPage('').node.set(PDFName.of('Annots'), doc.context.obj([{ Type: 'Annot', Subtype: 'Stamp', Rect: [10, 10, 60, 30], AP: { N: drawing } }]))
  // En esta página los recursos llevan las mismas imágenes, pero no las dibuja.
  expect(sizeOf('Plano')).toEqual({ width: 200, height: 100 })
  expect(sizeOf('Sello')).toEqual({ width: 50, height: 20 })
})

test('deja fuera las imágenes que se usan también donde no se pueden medir', async () => {
  const { doc, images, addPage, form, sizeOf } = await setUp(['Trama', 'Cortada', 'Normal'])
  addPage('q 10 0 0 10 0 0 cm /Trama Do /Normal Do /Cortada Do Q', {
    Pattern: { P0: form('/T Do', { Type: 'Pattern', PatternType: 1, Resources: { XObject: { T: images.Trama! } } }) },
  })
  expect(sizeOf('Trama')).toBeUndefined()
  expect(sizeOf('Normal')).toEqual({ width: 10, height: 10 })
  const other = doc.addPage()
  other.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { C: images.Cortada! } }))
  other.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(new Uint8Array([1, 2, 3]), { Filter: 'JPXDecode' })))
  expect(sizeOf('Cortada')).toBeUndefined()
})

test('deja fuera lo que una trama dibuja con la misma lista que la página', async () => {
  const { doc, addPage, form, sizeOf } = await setUp(['Comun'])
  const resources = addPage('q 20 0 0 20 0 0 cm /Comun Do Q').node.Resources()!
  const pattern = form('q 400 0 0 400 0 0 cm /Comun Do Q', { Type: 'Pattern', PatternType: 1, Resources: doc.context.register(resources) })
  resources.set(PDFName.of('Pattern'), doc.context.obj({ P0: pattern }))
  expect(sizeOf('Comun')).toBeUndefined()
})

test('si hay demasiados dibujos unos dentro de otros, no mide ninguno', async () => {
  const { images, addPage, form, sizeOf } = await setUp(['Im'])
  let inner = form('/Im Do', { Resources: { XObject: { Im: images.Im! } } })
  for (let i = 0; i < 3000; i++) inner = form('/Fm Do', { Resources: { XObject: { Fm: inner } } })
  addPage('/Fm Do', { XObject: { Fm: inner } })
  expect(sizeOf('Im')).toBeUndefined()
})

test('no se queda atrapado en un dibujo que se contiene a sí mismo', async () => {
  const { doc, images, addPage, form, sizeOf } = await setUp(['Im'])
  const list = doc.context.obj({ Im: images.Im! })
  const loop = form('q 2 0 0 2 0 0 cm /Yo Do Q 5 0 0 5 0 0 cm /Im Do', { Resources: { XObject: list } })
  list.set(PDFName.of('Yo'), loop)
  addPage('/Fm Do').node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { Fm: loop } }))
  expect(sizeOf('Im')).toEqual({ width: 5, height: 5 })
})
