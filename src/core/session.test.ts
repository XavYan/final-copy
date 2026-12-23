import { expect, test } from 'vitest'
import { session } from './session'

const out = (name: string) => ({ name, mime: 'application/pdf', bytes: Uint8Array.of(1) })

test('los archivos esperan hasta que se usan, y los demás siguen esperando', () => {
  const [a, b] = [out('a.pdf'), out('b.pdf')]
  session.carry([a, b])
  expect(session.waiting()).toEqual([a, b])
  session.use([{ bytes: a.bytes }])
  expect(session.waiting()).toEqual([b])
  session.use([{ bytes: Uint8Array.of(1) }])
  expect(session.waiting()).toEqual([b])
  session.carry([])
  expect(session.waiting()).toEqual([])
})
