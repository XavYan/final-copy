import { PDFArray, PDFDict, PDFName } from '@cantoo/pdf-lib'

/** Lecturas que no fallan si el PDF trae algo de otro tipo, cosa frecuente. */

export const name = (text: string) => PDFName.of(text)

export function dictAt(dict: PDFDict | undefined, key: string): PDFDict | undefined {
  const value = dict?.lookup(name(key))
  return value instanceof PDFDict ? value : undefined
}

export function arrayAt(dict: PDFDict | undefined, key: string): PDFArray | undefined {
  const value = dict?.lookup(name(key))
  return value instanceof PDFArray ? value : undefined
}

export function annotationsOf(page: PDFDict): PDFDict[] {
  const annotations = arrayAt(page, 'Annots')
  if (!annotations) return []
  return annotations.asArray().map((_, i) => annotations.lookup(i)).filter((item) => item instanceof PDFDict)
}
