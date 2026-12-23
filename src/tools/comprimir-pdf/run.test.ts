import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, vi } from 'vitest'
import { makeImage } from '../../../tests/fixtures/image'
import { file, makePdf } from '../../../tests/fixtures/make'
import { textOf } from '../../../tests/fixtures/read'
import { formatSize } from '../../core/files'
import type { InputFile } from '../../core/types'
import { comprimirPdf } from './index'
import { run } from './run'

vi.mock('../../core/jpegCodec', () => import('../../../tests/fixtures/codec'))

async function photos(count = 1, protect = false): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([300, 200])
    page.drawImage(await doc.embedJpg(makeImage('jpeg', 2000 + i, 1000)), { width: 300, height: 150 })
    page.drawText(`Foto ${i + 1}`, { x: 10, y: 170 })
  }
  if (protect) doc.encrypt({ userPassword: 'abc' })
  return doc.save()
}

const compress = (files: InputFile[], steps: string[] = []) =>
  run(files, { level: 'recomendada' }, { signal: new AbortController().signal, progress: (done, total) => steps.push(`${done}/${total}`) })

test('dice cuánto ha reducido el archivo', async () => {
  const bytes = await photos(2)
  const steps: string[] = []
  const result = await compress([file(bytes, 'informe.pdf')], steps)
  const [made] = result.files
  expect(made!.name).toBe('informe_comprimido.pdf')
  const less = Math.floor((1 - made!.bytes.length / bytes.length) * 100)
  expect(less).toBeGreaterThan(30)
  expect(result.notes).toEqual([`informe.pdf: de ${formatSize(bytes.length)} a ${formatSize(made!.bytes.length)}, un ${less} % menos.`])
  expect(result.warnings).toEqual([])
  expect(await textOf(made!.bytes)).toEqual(['Foto 1', 'Foto 2'])
  expect(steps).toEqual(['0/2', '1/2'])
})

test('no entrega un archivo que no ha podido reducir', async () => {
  const result = await compress([file(await makePdf({ pages: 1 }), 'informe.pdf')])
  expect(result.files).toEqual([])
  expect(result.warnings).toEqual(['No se ha podido reducir informe.pdf. Conserva tu original.'])
})

test('con varios, el que no se reduce va tal cual en el ZIP', async () => {
  const text = await makePdf({ pages: 1 })
  const files = [file(text, 'texto.pdf'), { ...file(await photos(1, true), 'foto.pdf'), password: 'abc' }]
  const result = await compress(files)
  expect(result.zipName).toBe('comprimidos.zip')
  expect(result.files.map(({ name }) => name)).toEqual(['texto.pdf', 'foto_comprimido.pdf'])
  expect(result.files[0]!.bytes).toEqual(text)
  expect(result.notes).toHaveLength(1)
  expect(result.warnings).toEqual([
    'foto.pdf tenía contraseña y el resultado no la tiene.',
    'No se ha podido reducir texto.pdf. En el resultado está tal cual.',
  ])
  expect(await textOf(result.files[1]!.bytes)).toEqual(['Foto 1'])

  const same = await compress([files[1]!, file(text, 'foto_comprimido.pdf')])
  expect(same.files.map(({ name }) => name)).toEqual(['foto_comprimido.pdf', 'foto_comprimido (2).pdf'])
  expect(same.warnings.at(-1)).toBe('No se ha podido reducir foto_comprimido.pdf. En el resultado está tal cual, como foto_comprimido (2).pdf.')

  const none = await compress([files[0]!, { ...files[0]!, id: 'otro' }])
  expect(none.files).toEqual([])
  expect(none.warnings).toEqual(['No se ha podido reducir ninguno de los archivos. Conserva tus originales.'])
})

test('el nivel se conserva al añadir archivos, pero no al empezar de cero', () => {
  expect(comprimirPdf.adapt!({ level: 'extrema' }, [file(new Uint8Array())])).toEqual({ level: 'extrema' })
  expect(comprimirPdf.adapt!({ level: 'extrema' }, [])).toEqual({ level: 'recomendada' })
})
