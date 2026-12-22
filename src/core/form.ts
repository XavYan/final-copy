import {
  concatTransformationMatrix,
  drawObject,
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
import { annotationsOf, arrayAt, dictAt, name } from './objects'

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
  const pages = doc.getPages().map((page) => ({ page, widgets: annotationsOf(page.node).filter(isWidget) }))
  if (pages.every(({ widgets }) => widgets.length === 0)) return { hadFields: false, incomplete: false }

  let incomplete = !drawPending(doc)
  for (const { page, widgets } of pages) {
    for (const widget of widgets) {
      if (isHidden(widget)) continue
      const appearance = appearanceOf(widget)
      const drawn = appearance !== undefined && stamp(page, widget, appearance)
      if (!drawn && hasText(widget)) incomplete = true
    }
    removeWidgets(page)
  }
  doc.catalog.delete(PDFName.of('AcroForm'))
  return { hadFields: true, incomplete }
}

function isWidget(annotation: unknown): annotation is PDFDict {
  return annotation instanceof PDFDict && annotation.lookup(name('Subtype')) === name('Widget')
}

function removeWidgets({ node }: PDFPage): void {
  const annotations = arrayAt(node, 'Annots')
  if (!annotations) return
  const rest = annotations.asArray().filter((_, i) => !isWidget(annotations.lookup(i)))
  node.set(name('Annots'), node.context.obj(rest))
}

/** Dibuja los campos que el lector tendría que dibujar al abrir el PDF. Devuelve si todos salen enteros. */
function drawPending(doc: PDFDocument): boolean {
  dropBrokenFields(doc)
  const form = doc.getForm()
  const redrawAll = form.acroForm.dict.lookup(name('NeedAppearances')) === PDFBool.True
  const font = form.getDefaultFont()
  const letters = new Set(font.getCharacterSet())
  let complete = true
  let fields: PDFField[] = []
  try {
    fields = form.getFields()
  } catch {
    // Los campos siguen saliendo con el dibujo que traían.
    complete = false
  }
  for (const field of fields) {
    try {
      const missing = field.needsAppearancesUpdate()
      if (!missing && !(redrawAll && isText(field))) continue
      const text = prepareText(field)
      const drawable = [...text].every((letter) => /\s/.test(letter) || letters.has(letter.codePointAt(0)!))
      if (!drawable) complete = false
      // Con letras que no se pueden escribir, vale más el dibujo que ya traía.
      if (missing || drawable) field.defaultUpdateAppearances(font)
    } catch {
      complete = false
    }
  }
  return complete
}

/** Hay programas que dejan en la lista campos borrados, y pdf-lib falla al encontrarlos. */
function dropBrokenFields(doc: PDFDocument): void {
  const visited = new Set<PDFDict>()
  const clean = (dict: PDFDict | undefined, key: string, typed: boolean) => {
    const list = arrayAt(dict, key)
    if (!dict || !list) return
    const good = list.asArray().filter((ref, i) => {
      const field = list.lookup(i)
      if (!(ref instanceof PDFRef) || !(field instanceof PDFDict) || visited.has(field)) return false
      visited.add(field)
      const hasType = typed || inheritsType(field)
      clean(field, 'Kids', hasType)
      return hasType || (arrayAt(field, 'Kids')?.size() ?? 0) > 0
    })
    dict.set(name(key), doc.context.obj(good))
  }
  const form = dictAt(doc.catalog, 'AcroForm')
  if (form) clean(form, 'Fields', false)
  else doc.catalog.delete(name('AcroForm'))
}

/** El tipo puede estar en el campo o en cualquiera de sus padres, aunque el padre no figure en la lista. */
function inheritsType(field: PDFDict): boolean {
  let current: PDFDict | undefined = field
  for (let depth = 0; current && depth < 32; depth++) {
    if (current.lookup(name('FT')) instanceof PDFName) return true
    current = dictAt(current, 'Parent')
  }
  return false
}

type TextField = PDFTextField | PDFDropdown | PDFOptionList

function isText(field: PDFField): field is TextField {
  return field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList
}

/** Deja el campo listo para que pdf-lib dibuje lo mismo que un lector, y devuelve ese texto. */
function prepareText(field: PDFField): string {
  if (field instanceof PDFTextField) {
    const text = field.getText() ?? ''
    if (!field.isPassword()) return text
    field.setText('*'.repeat(text.length))
    return ''
  }
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    // pdf-lib dibuja el valor interno de la opción («ES») y no su texto («España»).
    const { acroField } = field
    const options = acroField.getOptions().map(({ value, display }) => ({ value, text: display ?? value }))
    const selected = acroField.getValues().map((value) => {
      return options.find((option) => option.value.decodeText() === value.decodeText())?.text ?? value
    })
    acroField.setOptions(options.map(({ text }) => ({ value: text, display: text })))
    acroField.dict.set(name('V'), selected.length === 1 ? selected[0]! : field.doc.context.obj(selected))
    acroField.dict.delete(name('I'))
    return selected.map((value) => value.decodeText()).join('')
  }
  return ''
}

function isHidden(widget: PDFDict): boolean {
  const value = widget.lookup(name('F'))
  const flags = value instanceof PDFNumber ? value.asNumber() : 0
  const hidden = 1 << 1
  const noView = 1 << 5
  return (flags & (hidden | noView)) !== 0
}

/** El dibujo del campo en su estado actual, por ejemplo el de casilla marcada. */
function appearanceOf(widget: PDFDict): PDFRef | undefined {
  const appearances = dictAt(widget, 'AP')
  const states = dictAt(appearances, 'N')
  const state = widget.lookup(name('AS'))
  const entry = states ? states.get(state instanceof PDFName ? state : name('Off')) : appearances?.get(name('N'))
  return entry instanceof PDFRef && widget.context.lookup(entry) instanceof PDFStream ? entry : undefined
}

function hasText(widget: PDFDict): boolean {
  const value = widget.lookup(name('V')) ?? dictAt(widget, 'Parent')?.lookup(name('V'))
  return (value instanceof PDFString || value instanceof PDFHexString) && value.decodeText() !== ''
}

/** Coloca el dibujo en el hueco del campo como indica la norma (ISO 32000, 12.5.5). Devuelve si ha podido. */
function stamp(page: PDFPage, widget: PDFDict, ref: PDFRef): boolean {
  const { dict } = widget.context.lookup(ref, PDFStream)
  const box = numbers(dict, 'BBox')
  const rect = numbers(widget, 'Rect')
  if (box?.length !== 4 || rect?.length !== 4) return false
  const [a, b, c, d, e, f] = (numbers(dict, 'Matrix') ?? [1, 0, 0, 1, 0, 0]) as [number, number, number, number, number, number]
  const [x1, y1, x2, y2] = box as [number, number, number, number]
  const corners = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]] as const
  const xs = corners.map(([x, y]) => a * x + c * y + e)
  const ys = corners.map(([x, y]) => b * x + d * y + f)
  const from = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
  const to = { x: Math.min(rect[0]!, rect[2]!), y: Math.min(rect[1]!, rect[3]!), w: Math.abs(rect[2]! - rect[0]!), h: Math.abs(rect[3]! - rect[1]!) }
  if (!from.w || !from.h) return false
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
  return true
}

function numbers(dict: PDFDict, key: string): number[] | undefined {
  const array = arrayAt(dict, key)
  const values = array?.asArray().map((_, i) => array.lookup(i))
  return values?.every((value) => value instanceof PDFNumber) ? values.map((value) => value.asNumber()) : undefined
}
