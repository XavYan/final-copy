import { degrees, PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { file, makePdf } from '../../../tests/fixtures/make'
import { pixelsOf } from '../../../tests/fixtures/read'
import { inspectPdf } from '../../core/pdf'
import { type Cut, noCut } from './area'
import { type CropOptions, recortarPdf } from './index'
import { run } from './run'

async function crop(bytes: Uint8Array, cut: Partial<Cut>, options: Partial<CropOptions> = {}, password?: string) {
  const input = { ...file(bytes, 'informe.pdf'), password }
  const result = await run([input], { scope: 'todas', page: 1, cut: { ...noCut, ...cut }, ...options }, { signal: new AbortController().signal, progress() {} })
  expect(result.files[0]!.name).toBe('informe_recortado.pdf')
  return { bytes: result.files[0]!.bytes, warnings: result.warnings }
}

const visibleSizes = async (bytes: Uint8Array) =>
  (await inspectPdf(file(bytes))).pageSizes.map((size) => size.map((side) => Math.round(side * 100) / 100))

async function sized(...sizes: [number, number][]) {
  const doc = await PDFDocument.create()
  for (const size of sizes) doc.addPage(size)
  return doc
}

/** Qué cuarto de lo que se ve tiene tinta. */
async function inked(bytes: Uint8Array): Promise<string[]> {
  const { data, width, height } = await pixelsOf(bytes)
  const found = new Set<string>()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4]! < 100) found.add(`${y < height / 2 ? 'arriba' : 'abajo'}-${x < width / 2 ? 'izquierda' : 'derecha'}`)
    }
  }
  return [...found]
}

test('quita siempre el lado que se ve, aunque la página esté girada y con el origen en otro sitio', async () => {
  for (const rotate of [0, 90, 180, 270]) {
    const doc = await PDFDocument.create()
    const page = doc.addPage([300, 400])
    page.setMediaBox(-50, 70, 300, 400)
    page.setRotation(degrees(rotate))
    // Un punto en el cuarto de arriba a la izquierda de lo que se ve.
    const [x, y] = { 0: [20, 350], 90: [20, 20], 180: [250, 20], 270: [250, 350] }[rotate]!
    page.drawRectangle({ x: x! - 50, y: y! + 70, width: 20, height: 20 })
    const bytes = await doc.save()
    expect(await inked(bytes)).toEqual(['arriba-izquierda'])

    const [width, height] = rotate % 180 === 0 ? [300, 400] : [400, 300]
    const kept = (await crop(bytes, { bottom: 0.5, right: 0.25 })).bytes
    expect(await visibleSizes(kept)).toEqual([[width! * 0.75, height! / 2]])
    expect(await inked(kept)).not.toEqual([])
    expect(await inked((await crop(bytes, { top: 0.5 })).bytes)).toEqual([])
    expect(await inked((await crop(bytes, { left: 0.5 })).bytes)).toEqual([])
  }
})

test('en todas quita la misma proporción, y en una sola no toca las demás', async () => {
  const bytes = await (await sized([300, 400], [200, 300])).save()
  expect(await visibleSizes((await crop(bytes, { bottom: 0.5 })).bytes)).toEqual([[300, 200], [200, 150]])
  expect(await visibleSizes((await crop(bytes, { bottom: 0.5 }, { scope: 'una', page: 2 })).bytes)).toEqual([[300, 400], [200, 150]])
})

test('sobre una página ya recortada, no reaparece lo oculto', async () => {
  const doc = await sized([400, 400])
  doc.getPage(0).setCropBox(100, 100, 200, 200)
  const { bytes } = await crop(await doc.save(), { left: 0.5, top: 0.5 })
  expect(await visibleSizes(bytes)).toEqual([[100, 100]])
  expect((await PDFDocument.load(bytes)).getPage(0).getCropBox()).toEqual({ x: 200, y: 100, width: 100, height: 100 })
})

test('una página que está en dos sitios se recorta una sola vez', async () => {
  const doc = await sized([300, 400])
  const { ref } = doc.getPage(0)
  doc.catalog.Pages().set(PDFName.of('Kids'), doc.context.obj([ref, ref]))
  doc.catalog.Pages().set(PDFName.of('Count'), doc.context.obj(2))
  expect(await visibleSizes((await crop(await doc.save(), { bottom: 0.5 })).bytes)).toEqual([[300, 200], [300, 200]])
})

test('avisa de que lo recortado sigue dentro, y de lo que se pierde', async () => {
  const hidden = 'Lo recortado deja de verse, pero sigue dentro del archivo.'
  expect((await crop(await makePdf({ pages: 1 }), { top: 0.1 })).warnings).toEqual([hidden])
  const locked = await makePdf({ pages: 1, userPassword: 'clave' })
  expect((await crop(locked, { top: 0.1 }, {}, 'clave')).warnings).toEqual(['informe.pdf tenía contraseña y el resultado no la tiene.', hidden])
})

test('dice qué falta', () => {
  const problem = (cut: Partial<Cut>) => recortarPdf.validate({ scope: 'todas', page: 1, cut: { ...noCut, ...cut } }, [])
  expect(problem({})).toBe('Marca la parte de la página que quieres conservar.')
  expect(problem({ left: Number.NaN })).toBe('Corrige los márgenes escritos.')
  expect(problem({ left: 0.5, right: 0.5 })).toBe('Corrige los márgenes escritos.')
  expect(problem({ left: 0.5 })).toBeNull()
})
