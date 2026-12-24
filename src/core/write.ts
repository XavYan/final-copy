import { type PDFDocument, type PDFFont, type PDFImage, type RGB, rgb, StandardFonts } from '@cantoo/pdf-lib'
import { AppError, isMemoryError } from './errors'
import { plainImage, uprightSize } from './image'
import type { Letter } from './letters'
import type { InputFile } from './types'

const fonts: Record<Letter, StandardFonts> = {
  helvetica: StandardFonts.Helvetica,
  times: StandardFonts.TimesRoman,
  courier: StandardFonts.Courier,
}

export const embedLetter = (doc: PDFDocument, letter: Letter): Promise<PDFFont> => doc.embedFont(fonts[letter])

/** Lo que ocupa un texto al escribirlo. pdf-lib lo mide juntando parejas como «AV», pero no las junta al dibujar. */
export const widthOf = (font: PDFFont, text: string, size: number): number =>
  [...text].reduce((sum, char) => sum + font.widthOfTextAtSize(char, size), 0)

/** De «#17212b», como lo da el selector del navegador, a un color de PDF. */
export function colorOf(hex: string): RGB {
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]
  return rgb(red, green, blue)
}

export interface EmbeddedImage {
  image: PDFImage
  /** Cómo hay que girarla al dibujarla, con `upright`. */
  orientation: number
  /** Ancho y alto en píxeles, ya derecha. */
  size: [number, number]
}

/** Añade una foto al documento sin los datos que la acompañan, como el lugar. `fileName` es el nombre que se da si falla. */
export async function embedImage(doc: PDFDocument, file: InputFile, fileName: string): Promise<EmbeddedImage> {
  const { bytes, orientation } = plainImage(file)
  const image = await (file.mime === 'image/jpeg' ? doc.embedJpg(bytes) : doc.embedPng(bytes)).catch((cause) => {
    throw new AppError(isMemoryError(cause) ? 'memoria' : 'no-valido', { cause, fileName })
  })
  return { image, orientation, size: uprightSize(orientation, image.width, image.height) }
}
