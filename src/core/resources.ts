import { decodePDFRawStream, PDFArray, PDFDict, type PDFObject, PDFName, type PDFPageLeaf, PDFRawStream, PDFStream } from '@cantoo/pdf-lib'
import { annotationsOf, dictAt, name } from './objects'

const kinds = ['XObject', 'Font', 'Pattern', 'Shading', 'ExtGState', 'ColorSpace', 'Properties']
/** Se aplican sin que la página las nombre. */
const implicit = ['DefaultGray', 'DefaultRGB', 'DefaultCMYK']

/**
 * Deja en la página solo los recursos que nombra. Muchos programas, como
 * LibreOffice, usan una lista común para todo el documento, y al quitar o copiar
 * páginas las demás arrastrarían las imágenes de las que ya no están.
 */
export function trimResources(page: PDFPageLeaf, seen = new Set<PDFObject>()): void {
  const resources = page.getInheritableAttribute(name('Resources'))
  const dict = resources && page.context.lookup(resources)
  if (!(dict instanceof PDFDict)) return
  const used = new Set<string>()
  const contents = page.lookup(name('Contents'))
  const parts = contents instanceof PDFArray ? contents.asArray().map((_, i) => contents.lookup(i)) : [contents]
  // Un nombre puede quedar partido entre dos trozos si no se separan, pero no al revés.
  let readable = parts.every((part) => !part || collectNames(part, used))
  for (const annotation of annotationsOf(page)) {
    for (const drawing of streamsIn(dictAt(annotation, 'AP'))) {
      if (drawing.dict.has(name('Resources'))) trimForm(drawing, seen)
      else readable = collectNames(drawing, used) && readable
    }
  }
  const trimmed = readable && trim(dict, used, seen)
  if (trimmed) page.set(name('Resources'), trimmed)
}

/** Copia la lista con solo lo usado, o devuelve undefined si no se puede saber qué se usa. */
function trim(dict: PDFDict, used: Set<string>, seen: Set<PDFObject>): PDFDict | undefined {
  // Un dibujo incrustado sin recursos propios usa los de la página.
  const drawings = dictAt(dict, 'XObject')
  const pending = [...used]
  const visited = new Set<string>()
  while (pending.length > 0) {
    const key = pending.pop()!
    if (visited.has(key)) continue
    visited.add(key)
    const drawing = drawings?.lookup(PDFName.of(key))
    if (!(drawing instanceof PDFStream) || drawing.dict.lookup(name('Subtype')) !== name('Form')) continue
    if (drawing.dict.has(name('Resources'))) {
      trimForm(drawing, seen)
      continue
    }
    const inner = new Set<string>()
    if (!collectNames(drawing, inner)) return undefined
    for (const more of inner) {
      used.add(more)
      pending.push(more)
    }
  }
  for (const key of used) {
    const resource = (kind: string) => dictAt(dict, kind)?.lookup(PDFName.of(key))
    const font = resource('Font')
    if (font instanceof PDFDict && font.lookup(name('Subtype')) === name('Type3') && !trimType3(font, seen)) return undefined
    const pattern = resource('Pattern')
    if (pattern instanceof PDFStream) trimForm(pattern, seen)
    const state = resource('ExtGState')
    const mask = state instanceof PDFDict && dictAt(state, 'SMask')?.lookup(name('G'))
    if (mask instanceof PDFStream) trimForm(mask, seen)
  }
  const result = dict.clone()
  for (const kind of kinds) {
    const list = dictAt(dict, kind)
    if (!list) continue
    const kept = list.clone()
    for (const key of list.keys()) {
      const text = key.decodeText()
      // Los nombres con letras raras se dejan: cada programa los escribe a su manera.
      if (/[^\x20-\x7e]/.test(text)) continue
      if (!used.has(text) && !(kind === 'ColorSpace' && implicit.includes(text))) kept.delete(key)
    }
    result.set(name(kind), kept)
  }
  return result
}

function trimForm(drawing: PDFStream, seen: Set<PDFObject>): void {
  if (seen.has(drawing)) return
  seen.add(drawing)
  const resources = dictAt(drawing.dict, 'Resources')
  const used = new Set<string>()
  if (!resources || !collectNames(drawing, used)) return
  const trimmed = trim(resources, used, seen)
  if (trimmed) drawing.dict.set(name('Resources'), trimmed)
}

/** Las letras de estas fuentes son dibujos con sus propios recursos. Sin ellos, usan los de la página. */
function trimType3(font: PDFDict, seen: Set<PDFObject>): boolean {
  const resources = dictAt(font, 'Resources')
  if (!resources) return false
  if (seen.has(font)) return true
  seen.add(font)
  const used = new Set<string>()
  if (!streamsIn(dictAt(font, 'CharProcs')).every((letter) => collectNames(letter, used))) return true
  const trimmed = trim(resources, used, seen)
  if (trimmed) font.set(name('Resources'), trimmed)
  return true
}

/** Apunta todos los nombres (`/Im1`) que aparecen en un contenido. Devuelve si se ha podido leer. */
function collectNames(stream: PDFObject, names: Set<string>): boolean {
  if (!(stream instanceof PDFRawStream)) return false
  if (stream.contents.length === 0) return true
  let code: string
  try {
    code = new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode())
  } catch {
    return false
  }
  for (const [, raw] of code.matchAll(/\/([^\s\0/[\]<>(){}%]+)/g)) names.add(PDFName.of(raw!).decodeText())
  return true
}

function streamsIn(value: PDFObject | undefined, depth = 0): PDFStream[] {
  if (value instanceof PDFStream) return [value]
  if (!(value instanceof PDFDict) || depth > 2) return []
  return value.keys().flatMap((key) => streamsIn(value.lookup(key), depth + 1))
}
