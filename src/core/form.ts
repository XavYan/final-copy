import {
  concatTransformationMatrix,
  drawObject,
  PDFArray,
  PDFDict,
  type PDFDocument,
  PDFDropdown,
  type PDFField,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOptionList,
  type PDFPage,
  PDFRef,
  PDFBool,
  PDFStream,
  PDFString,
  PDFTextField,
  popGraphicsState,
  pushGraphicsState,
} from '@cantoo/pdf-lib'

export interface FlattenResult {
  hadFields: boolean
  /** Algún dato escrito no se ha podido dibujar entero. */
  incomplete: boolean
}

/**
 * Convierte los campos de formulario en contenido fijo de la página, tal como se
 * ven en un lector. No se usa `flatten()` de pdf-lib porque enseña los campos
 * ocultos, no actualiza los marcados como pendientes de dibujar y calla los que
 * no puede tratar.
 */
export function flattenForm(doc: PDFDocument): FlattenResult {
  const pages = doc.getPages().map((page) => ({ page, widgets: widgetsOf(page) }))
  if (pages.every(({ widgets }) => widgets.length === 0)) return { hadFields: false, incomplete: false }

  let incomplete = !drawPending(doc)
  for (const { page, widgets } of pages) {
    for (const widget of widgets) {
      if (isHidden(widget)) continue
      const appearance = appearanceOf(widget)
      if (appearance) stamp(page, widget, appearance)
      else if (hasText(widget)) incomplete = true
    }
    removeWidgets(page)
  }
  doc.catalog.delete(PDFName.of('AcroForm'))
  return { hadFields: true, incomplete }
}

const name = (text: string) => PDFName.of(text)

function annotationsOf(page: PDFPage): PDFArray | undefined {
  return page.node.lookupMaybe(name('Annots'), PDFArray)
}

function isWidget(annotation: unknown): annotation is PDFDict {
  return annotation instanceof PDFDict && annotation.lookup(name('Subtype')) === name('Widget')
}

function widgetsOf(page: PDFPage): PDFDict[] {
  const annotations = annotationsOf(page)
  return annotations ? annotations.asArray().map((_, i) => annotations.lookup(i)).filter(isWidget) : []
}

function removeWidgets(page: PDFPage): void {
  const annotations = annotationsOf(page)
  if (!annotations) return
  const rest = annotations.asArray().filter((_, i) => !isWidget(annotations.lookup(i)))
  page.node.set(name('Annots'), page.doc.context.obj(rest))
}

/** Dibuja los campos que el lector tendría que dibujar al abrir el PDF. Devuelve si todos salen enteros. */
function drawPending(doc: PDFDocument): boolean {
  const form = doc.getForm()
  const redrawAll = form.acroForm.dict.lookup(name('NeedAppearances')) === PDFBool.True
  const font = form.getDefaultFont()
  const letters = new Set(font.getCharacterSet())
  let complete = true
  for (const field of form.getFields()) {
    const text = field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList
    try {
      if (!(redrawAll && text) && !field.needsAppearancesUpdate()) continue
      field.defaultUpdateAppearances(font)
      if (![...textOf(field)].every((letter) => /\s/.test(letter) || letters.has(letter.codePointAt(0)!))) {
        complete = false
      }
    } catch {
      complete = false
    }
  }
  return complete
}

function textOf(field: PDFField): string {
  if (field instanceof PDFTextField) return field.getText() ?? ''
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) return field.getSelected().join('')
  return ''
}

function isHidden(widget: PDFDict): boolean {
  const flags = widget.lookupMaybe(name('F'), PDFNumber)?.asNumber() ?? 0
  const hidden = 1 << 1
  const noView = 1 << 5
  return (flags & (hidden | noView)) !== 0
}

/** El dibujo del campo en su estado actual, por ejemplo el de casilla marcada. */
function appearanceOf(widget: PDFDict): PDFRef | undefined {
  const normal = widget.lookupMaybe(name('AP'), PDFDict)
  let entry = normal?.get(name('N'))
  const states = normal?.lookup(name('N'))
  if (states instanceof PDFDict) entry = states.get(widget.lookupMaybe(name('AS'), PDFName) ?? name('Off'))
  return entry instanceof PDFRef && widget.context.lookup(entry) instanceof PDFStream ? entry : undefined
}

function hasText(widget: PDFDict): boolean {
  const value = widget.lookup(name('V')) ?? widget.lookupMaybe(name('Parent'), PDFDict)?.lookup(name('V'))
  return (value instanceof PDFString || value instanceof PDFHexString) && value.decodeText() !== ''
}

/** Coloca el dibujo en el hueco del campo como indica la norma (ISO 32000, 12.5.5). */
function stamp(page: PDFPage, widget: PDFDict, ref: PDFRef): void {
  const { dict } = widget.context.lookup(ref, PDFStream)
  const box = numbers(dict, 'BBox')
  const rect = numbers(widget, 'Rect')
  if (box?.length !== 4 || rect?.length !== 4) return
  const [a, b, c, d, e, f] = (numbers(dict, 'Matrix') ?? [1, 0, 0, 1, 0, 0]) as [number, number, number, number, number, number]
  const [x1, y1, x2, y2] = box as [number, number, number, number]
  const corners = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]] as const
  const xs = corners.map(([x, y]) => a * x + c * y + e)
  const ys = corners.map(([x, y]) => b * x + d * y + f)
  const from = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
  const to = { x: Math.min(rect[0]!, rect[2]!), y: Math.min(rect[1]!, rect[3]!), w: Math.abs(rect[2]! - rect[0]!), h: Math.abs(rect[3]! - rect[1]!) }
  if (!from.w || !from.h) return
  const sx = to.w / from.w
  const sy = to.h / from.h
  dict.set(name('Type'), name('XObject'))
  dict.set(name('Subtype'), name('Form'))
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(sx, 0, 0, sy, to.x - from.x * sx, to.y - from.y * sy),
    drawObject(page.node.newXObject('Campo', ref)),
    popGraphicsState(),
  )
}

function numbers(dict: PDFDict, key: string): number[] | undefined {
  const array = dict.lookup(name(key))
  if (!(array instanceof PDFArray)) return undefined
  return array.asArray().map((_, i) => array.lookup(i, PDFNumber).asNumber())
}
