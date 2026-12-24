import { PDFDict, type PDFDocument, PDFNumber, type PDFObject, PDFRawStream, PDFRef } from '@cantoo/pdf-lib'
import { type Matrix, pageSteps, readSteps, type Step } from './content'
import { annotationsOf, arrayAt, dictAt, name, valuesOf } from './objects'
import { plainData } from './streams'

export interface Size {
  width: number
  height: number
}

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
