import { beforeEach, expect, test, vi } from 'vitest'
import { makePdf } from '../../tests/fixtures/make'
import { detectType, openIncoming } from './intake'

vi.mock('./runner', async () => {
  const { inspectPdf } = await import('./pdf')
  return { inspectInWorker: inspectPdf }
})

const { signal } = new AbortController()
const ask = vi.fn<(name: string, wrong: boolean) => Promise<string | null>>()
const pdfOnly = ['application/pdf']
const incoming = (bytes: Uint8Array, name = 'a.pdf') => ({ name, read: async () => bytes })

beforeEach(() => ask.mockReset())

test('reconoce el tipo por el contenido', () => {
  expect(detectType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg')
  expect(detectType(Uint8Array.of(0x89, 0x50, 0x4e, 0x47))).toBe('image/png')
  expect(detectType(new TextEncoder().encode('\n%PDF-1.4'))).toBe('application/pdf')
  expect(detectType(new TextEncoder().encode('hola'))).toBeNull()
  expect(detectType(new Uint8Array())).toBeNull()
})

test('abre un PDF y cuenta sus páginas', async () => {
  const file = await openIncoming(incoming(await makePdf({ pages: 3 })), pdfOnly, ask, signal)
  expect(file).toMatchObject({ name: 'a.pdf', mime: 'application/pdf', pageCount: 3 })
  expect(file).not.toHaveProperty('password')
  expect(ask).not.toHaveBeenCalled()
})

test('pide la contraseña hasta acertar, y dice cuándo no es la buena', async () => {
  ask.mockResolvedValueOnce('mala').mockResolvedValueOnce('abc')
  const file = await openIncoming(incoming(await makePdf({ pages: 1, userPassword: 'abc' })), pdfOnly, ask, signal)
  expect(ask.mock.calls).toEqual([['a.pdf', false], ['a.pdf', true]])
  expect(file).toMatchObject({ password: 'abc', pageCount: 1 })
})

test('una contraseña vacía se vuelve a pedir', async () => {
  ask.mockResolvedValueOnce('').mockResolvedValueOnce(null)
  expect(await openIncoming(incoming(await makePdf({ pages: 1, userPassword: 'abc' })), pdfOnly, ask, signal)).toBeNull()
  expect(ask).toHaveBeenCalledTimes(2)
})

test('rechaza los archivos de otro tipo y los que no se pueden leer', async () => {
  await expect(openIncoming(incoming(Uint8Array.of(0xff, 0xd8, 0xff)), pdfOnly, ask, signal)).rejects.toMatchObject({ code: 'no-valido' })
  const unreadable = { name: 'x', read: () => Promise.reject(new DOMException('borrado', 'NotReadableError')) }
  await expect(openIncoming(unreadable, pdfOnly, ask, signal)).rejects.toMatchObject({ code: 'inesperado' })
})

test('solo la carga tolerante acepta los PDF dañados', async () => {
  const pdf = await makePdf({ pages: 2 })
  const cutFile = pdf.slice(0, pdf.length / 2)
  const headless = new TextEncoder().encode('basura\n1 0 obj\n<< >>\nendobj')
  for (const bytes of [cutFile, headless]) {
    await expect(openIncoming(incoming(bytes), pdfOnly, ask, signal)).rejects.toBeInstanceOf(Error)
    const file = await openIncoming(incoming(bytes), pdfOnly, ask, signal, true)
    expect(file).toMatchObject({ name: 'a.pdf', mime: 'application/pdf' })
    expect(file!.pageCount).toBeUndefined()
  }
  await expect(openIncoming(incoming(new TextEncoder().encode('hola')), pdfOnly, ask, signal, true)).rejects.toMatchObject({ code: 'no-valido' })
  ask.mockResolvedValueOnce('abc')
  expect(await openIncoming(incoming(await makePdf({ pages: 1, userPassword: 'abc' })), pdfOnly, ask, signal, true)).toMatchObject({ pageCount: 1 })
})
