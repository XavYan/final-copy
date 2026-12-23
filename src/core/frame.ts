import { PDFArray, type PDFContentStream, PDFDict, PDFName, PDFNumber, PDFPage, PDFPageLeaf, type PDFRef } from '@cantoo/pdf-lib'
import { type Matrix, pageSteps } from './content'
import { join } from './image'
import { dictAt, name } from './objects'

/** Los grados que gira la página al verla: 0, 90, 180 o 270. */
export function rotationOf(page: PDFPage): number {
  const rotate = page.node.getInheritableAttribute(PDFName.of('Rotate'))
  const value = rotate && page.doc.context.lookup(rotate)
  const angle = value instanceof PDFNumber ? value.asNumber() : 0
  return angle % 90 === 0 ? ((angle % 360) + 360) % 360 : 0
}

export interface Frame {
  width: number
  height: number
  /** Lleva de lo que se ve a las medidas propias de la página. */
  matrix: Matrix
}

/** La página tal como se ve, girada y recortada, con el origen abajo a la izquierda. */
export function frameOf(page: PDFPage): Frame {
  const [x, y, w, h] = visibleBox(page)
  switch (rotationOf(page)) {
    case 90:
      return { width: h, height: w, matrix: [0, 1, -1, 0, x + w, y] }
    case 180:
      return { width: w, height: h, matrix: [-1, 0, 0, -1, x + w, y + h] }
    case 270:
      return { width: h, height: w, matrix: [0, -1, 1, 0, x, y + h] }
    default:
      return { width: w, height: h, matrix: [1, 0, 0, 1, x, y] }
  }
}

type Box = [x: number, y: number, width: number, height: number]

function visibleBox(page: PDFPage): Box {
  // Sin medidas válidas, los lectores usan el tamaño carta.
  return common([() => page.getMediaBox(), () => page.getCropBox()]) ?? common([() => page.getMediaBox()]) ?? [0, 0, 612, 792]
}

/** La parte común de varios recuadros, si la hay. Pueden estar escritos desde cualquier esquina. */
function common(boxes: (() => { x: number; y: number; width: number; height: number })[]): Box | undefined {
  try {
    const all = boxes.map((box) => box())
    const left = Math.max(...all.map((box) => Math.min(box.x, box.x + box.width)))
    const right = Math.min(...all.map((box) => Math.max(box.x, box.x + box.width)))
    const bottom = Math.max(...all.map((box) => Math.min(box.y, box.y + box.height)))
    const top = Math.min(...all.map((box) => Math.max(box.y, box.y + box.height)))
    return right > left && top > bottom ? [left, bottom, right - left, top - bottom] : undefined
  } catch {
    return undefined
  }
}

/**
 * Dibuja sobre una página, o por debajo de lo que tiene, con las medidas de lo que
 * se ve. Lo que ya había queda aislado, aunque dejara cambiada la escala o el color.
 */
export function stamp(page: PDFPage, layer: 'encima' | 'debajo', draw: (sheet: PDFPage) => void): void {
  const { node, doc } = page
  const { context } = doc
  const contents = node.lookup(name('Contents'))
  // Una lista propia: la de antes puede ser también la de otra página.
  const before = contents instanceof PDFArray ? contents.asArray() : contents ? [node.get(name('Contents'))!] : []
  const write = (text: string) => context.register(context.stream(text))
  // Para los lectores de pantalla es un adorno, no parte del texto.
  const own = `/Artifact BMC ${addDrawing(node, drawingOf(page, draw))} Do EMC`
  if (layer === 'debajo') {
    node.set(name('Contents'), context.obj([write(own), ...before]))
    return
  }
  const { open, close } = isolation(contents)
  node.set(name('Contents'), context.obj([write('q '.repeat(open)), ...before, write('Q '.repeat(close) + own)]))
}

/** Lo dibujado, en un objeto aparte que lleva sus propias letras e imágenes. */
function drawingOf(page: PDFPage, draw: (sheet: PDFPage) => void): PDFRef {
  const { context } = page.doc
  const { width, height, matrix } = frameOf(page)
  const leaf = PDFPageLeaf.withContextAndParent(context, page.ref)
  const sheet = PDFPage.of(leaf, page.ref, page.doc)
  sheet.setMediaBox(0, 0, width, height)
  draw(sheet)
  const parts = leaf.Contents() as PDFArray
  const text = parts.asArray().map((ref) => {
    const part = context.lookup(ref) as PDFContentStream
    context.delete(ref as PDFRef)
    return part.getUnencodedContents()
  })
  const dict = { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height], Matrix: [...matrix], Resources: leaf.Resources()! }
  return context.register(context.flateStream(join(text), dict))
}

/**
 * Apunta un dibujo en los recursos de la página y da el nombre con el que se usa.
 * Muchas páginas pueden compartir la misma lista, y pdf-lib la copiaría entera en cada una.
 */
function addDrawing(node: PDFPageLeaf, ref: PDFRef): PDFName {
  const { context } = node
  const shared = node.getInheritableAttribute(name('Resources'))
  let resources = shared && context.lookup(shared)
  if (!(resources instanceof PDFDict)) {
    resources = context.obj({})
    node.set(name('Resources'), resources)
  }
  let drawings = dictAt(resources as PDFDict, 'XObject')
  if (!drawings) {
    drawings = context.obj({})
    ;(resources as PDFDict).set(name('XObject'), drawings)
  }
  const key = drawings.uniqueKey('FC')
  drawings.set(key, ref)
  return key
}

/** Cuántas veces hay que guardar el estado delante de un contenido, y recuperarlo detrás, para que no se note nada suyo. */
function isolation(contents: Parameters<typeof pageSteps>[0]): { open: number; close: number } {
  let depth = 0
  let lowest = 0
  for (const step of pageSteps(contents) ?? []) {
    if (step.do === 'q') depth++
    else if (step.do === 'Q') lowest = Math.min(lowest, --depth)
  }
  const open = 1 - lowest
  return { open, close: open + depth }
}
