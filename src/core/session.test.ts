import { expect, test } from 'vitest'
import { session } from './session'

const out = (name: string, mime: string) => ({ name, mime, bytes: Uint8Array.of(1) })

test('entrega una sola vez los archivos que admite la herramienta', () => {
  const pdf = out('a.pdf', 'application/pdf')
  const jpg = out('a.jpg', 'image/jpeg')
  session.carry([pdf, jpg])
  expect(session.waiting()).toEqual([pdf, jpg])
  expect(session.take(['application/pdf'])).toEqual([pdf])
  expect(session.take(['application/pdf'])).toEqual([])
  expect(session.waiting()).toEqual([jpg])
  session.carry([])
  expect(session.waiting()).toEqual([])
})
