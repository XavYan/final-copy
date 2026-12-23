import { PDFArray, PDFDict, type PDFDocument, PDFName, PDFNumber, type PDFObject, PDFRawStream, PDFRef } from '@cantoo/pdf-lib'
import { annotationsOf, arrayAt, dictAt, name, valuesOf } from './objects'
import { plainData } from './streams'

export interface Size {
  width: number
  height: number
}

type Matrix = readonly [number, number, number, number, number, number]
/** De lo que dibuja una página, lo que dice a qué tamaño se ven las imágenes. */
type Step = { do: 'q' | 'Q' } | { do: 'cm'; matrix: Matrix } | { do: 'Do'; name: PDFName }

/** Un archivo hecho para tardar puede repetir dibujos dentro de dibujos sin fin. */
const maxSteps = 5_000_000
const maxDepth = 100

/**
 * Por cada imagen, el mayor tamaño al que se ve, en puntos. Las que no se pueden
 * seguir no están: ni las que nadie dibuja, ni las que se usan además en una trama,
 * en una letra o en un contenido que no se puede leer.
 */
export function imageUses(doc: PDFDocument): Map<PDFRef, Size> {
  const uses = new Map<PDFRef, Size>()
  /** Las listas de imágenes que se han podido seguir enteras, y las que no. */
  const followed = new Set<PDFDict>()
  const unknown = new Set<PDFDict>()
  const steps = new Map<PDFObject, Step[] | undefined>()
  let left = maxSteps

  const stepsOf = (stream: PDFObject | undefined) => {
    if (!(stream instanceof PDFRawStream)) return undefined
    if (!steps.has(stream)) {
      const data = plainData(stream)
      steps.set(stream, data && readSteps(data))
    }
    return steps.get(stream)
  }

  const draw = (list: Step[] | undefined, resources: PDFDict | undefined, start: Matrix, inside: PDFObject[]) => {
    const drawings = dictAt(resources, 'XObject')
    if (drawings) (list ? followed : unknown).add(drawings)
    if (!list) return
    let matrix = start
    const saved: Matrix[] = []
    for (const step of list) {
      if (left-- <= 0) return
      if (step.do === 'q') saved.push(matrix)
      else if (step.do === 'Q') matrix = saved.pop() ?? matrix
      else if (step.do === 'cm') matrix = multiply(step.matrix, matrix)
      else if (step.do === 'Do') {
        const drawing = drawings?.lookup(step.name)
        if (!(drawing instanceof PDFRawStream) || inside.includes(drawing)) continue
        const ref = drawings!.get(step.name)
        const kind = drawing.dict.lookup(name('Subtype'))
        if (kind === name('Image') && ref instanceof PDFRef) {
          const [a, b, c, d] = matrix
          const before = uses.get(ref)
          uses.set(ref, { width: Math.max(before?.width ?? 0, Math.hypot(a, b)), height: Math.max(before?.height ?? 0, Math.hypot(c, d)) })
        } else if (kind === name('Form')) drawForm(drawing, resources, matrix, inside)
      }
    }
  }

  const drawForm = (form: PDFRawStream, outer: PDFDict | undefined, matrix: Matrix, inside: PDFObject[]) => {
    if (inside.length > maxDepth) left = 0
    if (left <= 0) return
    // Un dibujo sin recursos propios usa los de quien lo contiene.
    draw(stepsOf(form), dictAt(form.dict, 'Resources') ?? outer, multiply(matrixOf(form.dict), matrix), [...inside, form])
  }

  for (const { node } of doc.getPages()) {
    const unit = node.lookup(name('UserUnit'))
    const scale = unit instanceof PDFNumber ? unit.asNumber() : 1
    const start: Matrix = [scale, 0, 0, scale, 0, 0]
    const resources = node.getInheritableAttribute(name('Resources'))
    const dict = resources && doc.context.lookup(resources)
    draw(pageSteps(node.lookup(name('Contents')), stepsOf), dict instanceof PDFDict ? dict : undefined, start, [])
    for (const annotation of annotationsOf(node)) {
      for (const drawing of appearancesOf(annotation)) {
        const fitted = fitAppearance(annotation, drawing)
        if (fitted) drawForm(drawing, undefined, multiply(fitted, start), [])
      }
    }
  }

  if (left <= 0) return new Map()
  for (const ref of otherwiseUsed(doc, followed, unknown)) uses.delete(ref)
  return uses
}

/** Los trozos de una página se leen como uno solo, y entre dos hay siempre una separación. */
function pageSteps(contents: PDFObject | undefined, stepsOf: (stream: PDFObject | undefined) => Step[] | undefined): Step[] | undefined {
  if (!contents) return []
  if (!(contents instanceof PDFArray)) return stepsOf(contents)
  const parts = contents.asArray().map((_, i) => contents.lookup(i))
  if (parts.length === 1) return stepsOf(parts[0])
  const texts = parts.map((part) => (part instanceof PDFRawStream ? plainData(part) : undefined))
  const joined: number[] = []
  let size = 0
  for (const text of texts) {
    if (!text) return undefined
    joined.push(size)
    size += text.length + 1
  }
  const all = new Uint8Array(size).fill(0x20)
  texts.forEach((text, i) => all.set(text!, joined[i]))
  return readSteps(all)
}

/** Las imágenes a las que se llega por otro camino que las listas seguidas. */
function otherwiseUsed({ context }: PDFDocument, followed: Set<PDFDict>, unknown: Set<PDFDict>): Set<PDFRef> {
  const found = new Set<PDFRef>()
  const visit = (object: PDFObject): void => {
    // Una trama puede usar la misma lista que la página, y dibujar más grande lo que hay en ella.
    const list = dictAt(dictAt(unseenDrawing(object), 'Resources'), 'XObject')
    for (const value of list?.values() ?? []) if (value instanceof PDFRef) found.add(value)
    if (object instanceof PDFDict && followed.has(object) && !unknown.has(object)) return
    for (const value of valuesOf(object)) {
      if (value instanceof PDFRef) found.add(value)
      else visit(value)
    }
  }
  for (const [, object] of context.enumerateIndirectObjects()) visit(object)
  return found
}

/** Lo que se dibuja sin que la página lo diga con una orden «Do»: una trama, las letras de una fuente o una transparencia. */
function unseenDrawing(object: PDFObject): PDFDict | undefined {
  const dict = object instanceof PDFRawStream ? object.dict : object
  if (!(dict instanceof PDFDict)) return undefined
  if (dict.has(name('PatternType')) || dict.has(name('CharProcs'))) return dict
  const group = dict.has(name('S')) ? dict.lookup(name('G')) : undefined
  return group instanceof PDFRawStream ? group.dict : undefined
}

function appearancesOf(annotation: PDFDict): PDFRawStream[] {
  const appearance = dictAt(annotation, 'AP')
  return (appearance?.keys() ?? []).flatMap((key) => {
    const value = appearance!.lookup(key)
    // Una casilla tiene un dibujo por cada estado.
    const drawings = value instanceof PDFDict ? value.keys().map((state) => value.lookup(state)) : [value]
    return drawings.filter((drawing) => drawing instanceof PDFRawStream)
  })
}

/** Una nota se dibuja encajando su recuadro, ya girado, en el sitio que ocupa en la página. */
function fitAppearance(annotation: PDFDict, drawing: PDFRawStream): Matrix | undefined {
  const [rect, box] = [numbersAt(annotation, 'Rect', 4), numbersAt(drawing.dict, 'BBox', 4)]
  if (!rect || !box) return undefined
  const [a, b, c, d] = matrixOf(drawing.dict)
  const [width, height] = [box[2]! - box[0]!, box[3]! - box[1]!]
  const shown = [Math.abs(a * width) + Math.abs(c * height), Math.abs(b * width) + Math.abs(d * height)]
  if (!shown.every((side) => side > 0)) return undefined
  return [Math.abs(rect[2]! - rect[0]!) / shown[0]!, 0, 0, Math.abs(rect[3]! - rect[1]!) / shown[1]!, 0, 0]
}

function matrixOf(dict: PDFDict): Matrix {
  return (numbersAt(dict, 'Matrix', 6) as Matrix | undefined) ?? [1, 0, 0, 1, 0, 0]
}

function numbersAt(dict: PDFDict, key: string, count: number): number[] | undefined {
  const list = arrayAt(dict, key)
  const numbers = list?.asArray().map((_, i) => list.lookup(i))
  if (numbers?.length !== count || !numbers.every((item) => item instanceof PDFNumber)) return undefined
  return numbers.map((item) => (item as PDFNumber).asNumber())
}

/** Primero se aplica la primera y luego la segunda. */
function multiply([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix {
  return [a * g + b * i, a * h + b * j, c * g + d * i, c * h + d * j, e * g + f * i + k, e * h + f * j + l]
}

const isSpace = (byte: number | undefined) => byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09 || byte === 0x0c || byte === 0
const isDelimiter = (byte: number) => '()<>[]{}/%'.includes(String.fromCharCode(byte))

/** Lee un contenido y se queda con lo que mueve o dibuja. Se salta enteros los textos y las imágenes escritas dentro. */
function readSteps(data: Uint8Array): Step[] {
  const steps: Step[] = []
  /** Lo último que se ha escrito antes de la orden: números, o el nombre de un dibujo. */
  let numbers: number[] = []
  let named: PDFName | undefined
  let at = 0
  while (at < data.length) {
    const byte = data[at]!
    if (isSpace(byte)) at++
    else if (byte === 0x25) at = endOfLine(data, at)
    else if (byte === 0x28) at = endOfText(data, at)
    else if (byte === 0x3c && data[at + 1] !== 0x3c) at = after(data, 0x3e, at)
    else if (byte === 0x2f) {
      const end = endOfWord(data, at + 1)
      named = PDFName.of(wordAt(data, at + 1, end))
      at = end
    } else if (isDelimiter(byte)) at++
    else {
      const end = endOfWord(data, at)
      const word = wordAt(data, at, end)
      at = end
      if (/^[-+.\d]/.test(word)) {
        numbers.push(Number.parseFloat(word.replace(/^([-+])[-+]+/, '$1')) || 0)
        continue
      }
      if (word === 'q' || word === 'Q') steps.push({ do: word })
      else if (word === 'cm' && numbers.length >= 6) steps.push({ do: 'cm', matrix: numbers.slice(-6) as unknown as Matrix })
      else if (word === 'Do' && named) steps.push({ do: 'Do', name: named })
      else if (word === 'ID') at = endOfInlineImage(data, at)
      numbers = []
      named = undefined
    }
  }
  return steps
}

const wordAt = (data: Uint8Array, from: number, to: number) => String.fromCharCode(...data.subarray(from, Math.min(to, from + 1000)))

function endOfWord(data: Uint8Array, from: number): number {
  let at = from
  while (at < data.length && !isSpace(data[at]) && !isDelimiter(data[at]!)) at++
  return at
}

function endOfLine(data: Uint8Array, from: number): number {
  let at = from
  while (at < data.length && data[at] !== 0x0a && data[at] !== 0x0d) at++
  return at
}

function after(data: Uint8Array, byte: number, from: number): number {
  const at = data.indexOf(byte, from)
  return at < 0 ? data.length : at + 1
}

/** Un texto puede llevar paréntesis dentro, sueltos con una barra delante o por parejas. */
function endOfText(data: Uint8Array, from: number): number {
  let depth = 0
  for (let at = from; at < data.length; at++) {
    const byte = data[at]
    if (byte === 0x5c) at++
    else if (byte === 0x28) depth++
    else if (byte === 0x29 && --depth === 0) return at + 1
  }
  return data.length
}

/** Los píxeles pueden contener por casualidad las letras del final, «EI», pero detrás no vendría texto. */
function endOfInlineImage(data: Uint8Array, from: number): number {
  let first: number | undefined
  for (let at = data.indexOf(0x45, from); at >= 0; at = data.indexOf(0x45, at + 1)) {
    const end = at + 2
    if (data[at + 1] !== 0x49 || (end < data.length && !isSpace(data[end]))) continue
    if (data.subarray(end, end + 20).every((byte) => (byte >= 0x20 && byte < 0x7f) || (isSpace(byte) && byte !== 0))) return end
    first ??= end
  }
  return first ?? data.length
}
