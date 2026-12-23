import {
  concatTransformationMatrix,
  PDFArray,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  PDFPage,
  popGraphicsState,
  pushGraphicsState,
} from '@cantoo/pdf-lib'
import { type Matrix, pageSteps } from './content'
import { name } from './objects'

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
export function stamp(page: PDFPage, layer: 'encima' | 'debajo', draw: (page: PDFPage) => void): void {
  const { node, doc } = page
  const { context } = doc
  const { matrix } = frameOf(page)
  const contents = node.lookup(name('Contents'))
  // Una lista propia: la de antes puede ser también la de otra página.
  const before = contents instanceof PDFArray ? contents.asArray() : contents ? [node.get(name('Contents'))!] : []
  node.set(name('Contents'), context.obj([]))
  // pdf-lib sigue escribiendo donde escribió la última vez. Con otro PDFPage empieza un contenido nuevo.
  const fresh = PDFPage.of(node, page.ref, doc)
  fresh.pushOperators(
    // Para los lectores de pantalla es un adorno, no parte del texto.
    PDFOperator.of(PDFOperatorNames.BeginMarkedContent, [name('Artifact')]),
    pushGraphicsState(),
    concatTransformationMatrix(...(matrix as [number, number, number, number, number, number])),
  )
  draw(fresh)
  fresh.pushOperators(popGraphicsState(), PDFOperator.of(PDFOperatorNames.EndMarkedContent))
  const drawn = (node.lookup(name('Contents')) as PDFArray).asArray()
  if (layer === 'debajo') {
    node.set(name('Contents'), context.obj([...drawn, ...before]))
    return
  }
  const { open, close } = isolation(contents)
  const write = (operator: string, count: number) => context.register(context.stream(`${operator} `.repeat(count)))
  node.set(name('Contents'), context.obj([write('q', open), ...before, write('Q', close), ...drawn]))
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
