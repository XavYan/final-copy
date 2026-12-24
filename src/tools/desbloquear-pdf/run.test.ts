import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { expect, test, vi } from 'vitest'
import { file, makePdf, type PdfOptions } from '../../../tests/fixtures/make'
import { textOf } from '../../../tests/fixtures/read'
import { isProtected } from '../../core/pdf'
import type { InputFile } from '../../core/types'
import { run } from './run'

async function unlock(...files: InputFile[]) {
  const progress = vi.fn()
  return { ...(await run(files, {}, { signal: new AbortController().signal, progress })), progress }
}

const locked = async (options: Partial<PdfOptions> = {}, name = 'nomina.pdf'): Promise<InputFile> => ({
  ...file(await makePdf({ pages: 2, userPassword: 'abc', ownerPassword: 'jefe', ...options }), name),
  password: 'abc',
})

test.each(['RC4-40', 'RC4-128', 'AES-128', 'AES-256'] as const)('quita la contraseña de un PDF con %s', async (algorithm) => {
  const { files, warnings, progress } = await unlock(await locked({ algorithm }))
  expect(files).toHaveLength(1)
  expect(files[0]).toMatchObject({ name: 'nomina_desbloqueado.pdf', mime: 'application/pdf' })
  expect(await textOf(files[0]!.bytes)).toEqual(['Página 1', 'Página 2'])
  expect(await isProtected(file(files[0]!.bytes))).toBe(false)
  // Es justo lo que se ha pedido, así que no se avisa.
  expect(warnings).toEqual([])
  expect(progress.mock.calls).toEqual([[1, 1]])
})

test('sirve también la contraseña de permisos', async () => {
  const { files } = await unlock({ ...(await locked()), password: 'jefe' })
  expect(await isProtected(file(files[0]!.bytes))).toBe(false)
})

test('quita las restricciones de un PDF que se abre sin contraseña', async () => {
  const input = file(await makePdf({ pages: 1, ownerPassword: 'x', permissions: { copying: false } }))
  expect(await isProtected(input)).toBe(true)
  const { files, warnings } = await unlock(input)
  expect(await isProtected(file(files[0]!.bytes))).toBe(false)
  expect(await textOf(files[0]!.bytes)).toEqual(['Página 1'])
  expect(warnings).toEqual([])
})

test('dice cuáles no estaban protegidos y no los repite', async () => {
  const libre = file(await makePdf({ pages: 1 }), 'libre.pdf')
  const mixed = await unlock(await locked(), libre, await locked({}, 'b.pdf'))
  expect(mixed.files.map(({ name }) => name)).toEqual(['nomina_desbloqueado.pdf', 'b_desbloqueado.pdf'])
  expect(mixed.zipName).toBe('desbloqueados.zip')
  expect(mixed.warnings).toEqual(['libre.pdf no estaba protegido y no está en el resultado.'])
  expect((await unlock(libre)).files).toEqual([])
  expect((await unlock(libre)).warnings).toEqual(['libre.pdf no estaba protegido.'])
})

test('avisa si el PDF estaba firmado', async () => {
  const doc = await PDFDocument.load(await makePdf({ pages: 1 }))
  const field = doc.context.register(doc.context.obj({ FT: 'Sig', V: { Type: 'Sig' } }))
  doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [field] }))
  doc.encrypt({ ownerPassword: 'x' })
  const { warnings } = await unlock(file(await doc.save({ updateFieldAppearances: false }), 'firmado.pdf'))
  expect(warnings).toEqual(['La firma digital de firmado.pdf deja de ser válida.'])
})
