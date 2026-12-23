import { type PDFDocument, type PDFFont, type RGB, rgb, StandardFonts } from '@cantoo/pdf-lib'
import type { Letter } from './letters'

const fonts: Record<Letter, StandardFonts> = {
  helvetica: StandardFonts.Helvetica,
  times: StandardFonts.TimesRoman,
  courier: StandardFonts.Courier,
}

export const embedLetter = (doc: PDFDocument, letter: Letter): Promise<PDFFont> => doc.embedFont(fonts[letter])

/** De «#17212b», como lo da el selector del navegador, a un color de PDF. */
export function colorOf(hex: string): RGB {
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]
  return rgb(red, green, blue)
}
