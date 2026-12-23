import { PDFArray, PDFDict, PDFHexString, PDFName, type PDFObject, PDFStream } from '@cantoo/pdf-lib'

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

/** Los valores que contiene un objeto, sin seguir las referencias. */
export function valuesOf(object: PDFObject): PDFObject[] {
  if (object instanceof PDFArray) return object.asArray()
  if (object instanceof PDFDict) return object.values()
  if (object instanceof PDFStream) return object.dict.values()
  return []
}

export function isWidget(annotation: unknown): annotation is PDFDict {
  return annotation instanceof PDFDict && annotation.lookup(name('Subtype')) === name('Widget')
}

export function toHex(bytes: Uint8Array): PDFHexString {
  return PDFHexString.of(Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''))
}
