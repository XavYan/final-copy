import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test } from 'vitest'
import { type Letter, letterProblem, missingLetters } from './letters'
import { embedLetter } from './write'

test.each<Letter>(['helvetica', 'times', 'courier'])('sabe qué caracteres tiene %s', async (letter) => {
  const font = await embedLetter(await PDFDocument.create(), letter)
  const known = new Set(font.getCharacterSet())
  const wrong = Array.from({ length: 0xffff }, (_, i) => i + 1)
    .filter((code) => (code < 0xd800 || code > 0xdfff) && String.fromCodePoint(code).normalize('NFC') === String.fromCodePoint(code))
    .filter((code) => missingLetters(String.fromCodePoint(code)).length === 0 !== known.has(code))
  expect(wrong).toEqual([])
})

test('dice los caracteres que faltan, sin repetir', () => {
  expect(missingLetters('Ωmega Ω 😀 →')).toEqual(['Ω', '😀', '→'])
  // Los nombres de archivo de Mac llevan las tildes sueltas.
  expect(missingLetters('Pa\u0301gina «n.º 1» — 5 €')).toEqual([])
  expect(letterProblem('Ω')).toBe('La letra no tiene este carácter: Ω.')
  expect(letterProblem('Ω y →')).toBe('La letra no tiene estos caracteres: Ω →.')
  expect(letterProblem('Hola')).toBeUndefined()
})
