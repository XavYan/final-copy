import { expect, test } from 'vitest'
import { readZip } from '../../tests/fixtures/zip'
import { baseName, formatSize, uniqueNames, zipFiles } from './files'
import type { OutputFile } from './types'

const out = (name: string, ...bytes: number[]): OutputFile => ({
  name,
  mime: 'image/jpeg',
  bytes: Uint8Array.from(bytes),
})
const names = (...list: string[]) => uniqueNames(list.map((name) => out(name))).map((f) => f.name)

test('quita solo la extensión del archivo', () => {
  expect(baseName('Informe.final.PDF')).toBe('Informe.final')
  expect(baseName('foto.jpeg')).toBe('foto')
  expect(baseName('Acta 2.0')).toBe('Acta 2.0')
  expect(baseName('.pdf')).toBe('documento')
})

test('numera los nombres repetidos', () => {
  expect(names('foto.jpg', 'foto.jpg')).toEqual(['foto.jpg', 'foto (2).jpg'])
  expect(names('foto.jpg', 'foto.jpg', 'foto.jpg')).toEqual(['foto.jpg', 'foto (2).jpg', 'foto (3).jpg'])
  expect(names('Foto.jpg', 'foto.JPG')).toEqual(['Foto.jpg', 'foto (2).JPG'])
  expect(names('año.jpg'.normalize('NFC'), 'año.jpg'.normalize('NFD'))[1]).toMatch(/ \(2\)\.jpg$/)
  expect(names('a', 'a', 'a (2)')).toEqual(['a', 'a (2)', 'a (2) (2)'])
  expect(names('.pdf', '.pdf')).toEqual(['.pdf', '.pdf (2)'])
})

test('escribe el tamaño con coma decimal', () => {
  expect(formatSize(2_400_000)).toBe('2,4 MB')
  expect(formatSize(0)).toBe('0 B')
  expect(formatSize(999)).toBe('999 B')
  expect(formatSize(12_340)).toBe('12,3 kB')
  expect(formatSize(999_999)).toBe('1 MB')
  expect(formatSize(3_000_000_000)).toBe('3 GB')
})

test('el ZIP guarda todos los archivos, también los de nombre repetido', async () => {
  const files = readZip(await zipFiles([out('año.jpg', 1, 2), out('año.jpg', 3), out('vacío.jpg')]))
  expect([...files]).toEqual([
    ['año.jpg', Uint8Array.of(1, 2)],
    ['año (2).jpg', Uint8Array.of(3)],
    ['vacío.jpg', new Uint8Array()],
  ])
})
