import { PDFArray, PDFDict, PDFDocument, PDFInvalidObject, PDFNumber, type PDFObject, PDFRawStream, PDFRef, PDFWriter } from '@cantoo/pdf-lib'
import { bytesOf, latin1 } from './bytes'
import { AppError, isMemoryError } from './errors'
import { arrayAt, dictAt, isWidget, name, valuesOf } from './objects'
import { lastIndexOf, load, openPdf, removeOldXref } from './pdf'
import { readStream } from './streams'
import type { InputFile } from './types'

export interface Repair {
  doc: PDFDocument
  /** Páginas que decía tener el original, si se sabe. */
  expected: number | null
  /** Páginas del resultado a las que les falta algo, desde 1. */
  incomplete: number[]
  damaged: boolean
}

/** Rehace un PDF con todo lo que se puede leer de él. Falla con `irreparable` si no queda ninguna página. */
export async function repairPdf(file: InputFile): Promise<Repair> {
  const intact = await openIfIntact(file)
  const doc = intact ?? (await openBroken(file))
  const broken = mendStreams(doc, file.bytes)
  const sound = intact !== undefined && hasGoodIndex(file.bytes)
  if (sound && broken.size === 0) return { doc, expected: doc.getPageCount(), incomplete: [], damaged: false }

  const { pages, expected } = collectPages(doc)
  // En un PDF entero puede haber referencias a cosas que nunca existieron.
  const isWhole = wholeness(doc, broken, !sound)
  const states = pages.map((page) => stateOf(page.dict, isWhole))
  // Si casi ninguna se lee, lo demás es casualidad: el archivo estaba cifrado y se ha perdido la clave.
  const empty = states.filter((state) => state === 'vacia').length
  if (empty === pages.length || (empty * 2 > pages.length && !states.includes('entera'))) throw new AppError('irreparable')
  writeTree(doc, pages)
  return {
    doc: await rewrite(doc),
    expected: expected === null ? null : Math.max(expected, pages.length),
    incomplete: states.flatMap((state, i) => (state === 'entera' ? [] : [i + 1])),
    damaged: true,
  }
}

async function openIfIntact(file: InputFile): Promise<PDFDocument | undefined> {
  try {
    return await openPdf(file)
  } catch (error) {
    if (error instanceof AppError && (error.code === 'danado' || error.code === 'no-valido')) return undefined
    throw error
  }
}

async function openBroken(file: InputFile): Promise<PDFDocument> {
  const bytes = withEnds(file.bytes)
  // El final suele quedar a medias, y pdf-lib no sigue si no entiende esa parte.
  const end = lastIndexOf(bytes, 'trailer')
  const attempts = [() => bytes, () => bytes.slice(0, Math.max(end, 0)), () => withoutIndexes(bytes)]
  for (const attempt of attempts) {
    try {
      const doc = await load({ ...file, bytes: attempt() })
      if (!doc.context.isDecrypted && isEncrypted(doc)) break
      removeOldXref(doc)
      if (allPages(doc).length > 0) return doc
    } catch (error) {
      if (isMemoryError(error)) throw new AppError('memoria', { cause: error })
      if (error instanceof AppError) {
        // Si no se ha podido pedir la contraseña, no sirve de nada decir que no es la buena.
        if (error.code === 'contrasena' && !file.password) break
        throw error
      }
    }
  }
  throw new AppError('irreparable')
}

/** Pone una cabecera si falta, y cierra el último objeto por si el archivo está cortado por ahí. */
function withEnds(bytes: Uint8Array): Uint8Array {
  const head = /%PDF-\d+\.\d/.test(latin1(bytes.subarray(0, 1024))) ? '' : '%PDF-1.7\n'
  const tail = lastIndexOf(bytes.subarray(-1024), '%%EOF') < 0 ? '\nendstream\nendobj\n' : ''
  const result = new Uint8Array(head.length + bytes.length + tail.length)
  result.set(bytesOf(head))
  result.set(bytes, head.length)
  result.set(bytesOf(tail), head.length + bytes.length)
  return result
}

/** Tacha los índices antiguos, que solo estorban cuando no se entienden. */
function withoutIndexes(bytes: Uint8Array): Uint8Array {
  const result = bytes.slice()
  for (const word of ['trailer', 'xref']) {
    for (let at = lastIndexOf(result, word); at >= 0; at = lastIndexOf(result.subarray(0, at), word)) {
      result.fill(0x20, at, at + word.length)
    }
  }
  return result
}

/** Un archivo cortado puede perder el aviso de que está cifrado, pero conservar los datos del cifrado. */
function isEncrypted({ context }: PDFDocument): boolean {
  if (context.lookup(context.trailerInfo.Encrypt)) return true
  return context.enumerateIndirectObjects().some(([, object]) => {
    return object instanceof PDFDict && object.has(name('O')) && object.has(name('U')) && object.has(name('P')) && object.has(name('V'))
  })
}

/** Si el índice del final apunta bien a los objetos. pdf-lib no lo usa, pero otros lectores sí. */
function hasGoodIndex(bytes: Uint8Array): boolean {
  const end = lastIndexOf(bytes, 'startxref')
  const offset = Number(/^startxref\s+(\d+)/.exec(latin1(bytes.subarray(Math.max(end, 0), end + 40)))?.[1])
  if (!(offset > 0)) return false
  // Si hay algo delante de la cabecera, hay quien cuenta desde ella.
  const header = latin1(bytes.subarray(0, 1024)).indexOf('%PDF-')
  return [0, header].some((base) => {
    const startsAt = (from: number, title: RegExp) => title.test(latin1(bytes.subarray(base + from, base + from + 40)))
    if (startsAt(offset, /^\s*\d+\s+\d+\s+obj/)) return true
    if (!startsAt(offset, /^\s*xref\s/)) return false
    // Bastan los primeros cien mil objetos.
    const rows = latin1(bytes.subarray(base + offset, base + offset + 2_000_000)).split('trailer')[0]!
    let number = 0
    for (const [, first, second, use] of rows.matchAll(/(\d+)\s+(\d+)(?:\s*([nf])\b)?/g)) {
      if (!use) number = Number(first)
      else if (use === 'n' && !startsAt(Number(first), new RegExp(`^\\s*${number}\\s+${Number(second)}\\s+obj`))) return false
      if (use) number++
    }
    return true
  })
}

/** Vuelve a escribir los contenidos comprimidos que solo se leen en parte. Devuelve a cuáles les falta algo. */
function mendStreams({ context }: PDFDocument, bytes: Uint8Array): Set<PDFObject> {
  const broken = new Set<PDFObject>()
  const cut = lastIndexOf(bytes.subarray(-1024), '%%EOF') < 0
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(name('Type')) === name('ObjStm')) continue
    const { data, filters, params, state } = readStream(object)
    // El contenido por el que se cortó el archivo termina igual que él.
    const last = cut && state === 'entero' && object.contents.length > 0 && endsLike(object.contents, bytes)
    if (state === 'entero' && !last) continue
    let mended = object
    if (state !== 'entero') {
      const packed = context.flateStream(data)
      const dict = object.dict.clone()
      dict.set(name('Filter'), context.obj([name('FlateDecode'), ...filters]))
      if (params.some(Boolean)) dict.set(name('DecodeParms'), context.obj([null, ...params.map((value) => value ?? null)] as PDFObject[]))
      else dict.delete(name('DecodeParms'))
      mended = PDFRawStream.of(dict, packed.getContents())
      context.assign(ref, mended)
    }
    if (state !== 'sinCierre') broken.add(mended)
  }
  return broken
}

function endsLike(contents: Uint8Array, bytes: Uint8Array): boolean {
  const end = (data: Uint8Array) => latin1(data.subarray(-64)).replace(/[\r\n]+$/, '').slice(-32)
  return end(contents) === end(bytes)
}

interface FoundPage {
  dict: PDFDict
  ref: PDFRef
}

const isPage = (object: unknown): object is PDFDict => object instanceof PDFDict && object.lookup(name('Type')) === name('Page')

const allPages = ({ context }: PDFDocument): FoundPage[] =>
  context.enumerateIndirectObjects().flatMap(([ref, dict]) => (isPage(dict) ? [{ ref, dict }] : []))

/** Las páginas en su orden, aunque falten partes del árbol que las une. */
function collectPages(doc: PDFDocument): { pages: FoundPage[]; expected: number | null } {
  const { context } = doc
  const pages: FoundPage[] = []
  const seen = new Set<PDFObject>()
  let complete = true
  const nodes = context.enumerateIndirectObjects().flatMap(([ref, dict]) => {
    const type = dict instanceof PDFDict && dict.lookup(name('Type'))
    return dict instanceof PDFDict && (type === name('Page') || type === name('Pages')) ? [{ ref, dict }] : []
  })
  const childrenOf = (parent: PDFObject) => nodes.filter(({ dict }) => dict.get(name('Parent')) === parent)

  const visit = (kid: PDFObject): void => {
    if (seen.has(kid)) return
    seen.add(kid)
    const node = context.lookup(kid)
    if (!(node instanceof PDFDict)) {
      // Falta una rama: sus hijas saben de dónde colgaban.
      complete = false
      childrenOf(kid).forEach(({ ref }) => visit(ref))
      return
    }
    const kids = arrayAt(node, 'Kids')
    if (kids) kids.asArray().forEach(visit)
    else if (node.lookup(name('Type')) === name('Pages')) complete = false
    else pages.push({ dict: node, ref: kid instanceof PDFRef ? kid : context.register(node) })
  }

  const root = dictAt(catalogOf(doc), 'Pages')
  if (root) visit(catalogOf(doc)!.get(name('Pages'))!)
  if (!root || !complete) {
    // Las que se quitaron del documento a propósito tienen su rama entera, y no se recuperan.
    const top = nodes.filter(({ dict }) => !(context.lookup(dict.get(name('Parent'))) instanceof PDFDict))
    top.forEach(({ ref }) => visit(ref))
  }
  const tops = root ? [root] : nodes.filter(({ dict }) => dict.lookup(name('Type')) === name('Pages') && !dict.has(name('Parent'))).map(({ dict }) => dict)
  const count = tops.length === 1 ? tops[0]!.lookup(name('Count')) : undefined
  return { pages, expected: count instanceof PDFNumber && count.asNumber() > 0 ? count.asNumber() : null }
}

function catalogOf({ context }: PDFDocument): PDFDict | undefined {
  const catalog = context.lookup(context.trailerInfo.Root)
  return catalog instanceof PDFDict ? catalog : undefined
}

/** Dice si a un objeto no le falta nada de lo que usa. */
function wholeness({ context }: PDFDocument, broken: Set<PDFObject>, mustExist: boolean): (object: PDFObject | undefined) => boolean {
  const known = new Map<PDFObject, boolean>()
  const check = (object: PDFObject | undefined): boolean => {
    if (object instanceof PDFRef) {
      const before = known.get(object)
      if (before !== undefined) return before
      known.set(object, true)
      const target = context.lookup(object)
      const whole = target ? check(target) : !mustExist
      known.set(object, whole)
      return whole
    }
    if (!object) return true
    if (object instanceof PDFInvalidObject || broken.has(object)) return false
    return valuesOf(object).every(check)
  }
  return check
}

function stateOf(page: PDFDict, isWhole: (object: PDFObject | undefined) => boolean): 'entera' | 'incompleta' | 'vacia' {
  // A un contenido sin su final solo le queda el diccionario.
  const isStream = (object: PDFObject | undefined) => isWhole(object) && !(page.context.lookup(object) instanceof PDFDict)
  const contents = page.lookup(name('Contents'))
  const parts = contents instanceof PDFArray ? contents.asArray() : [page.get(name('Contents'))]
  if (page.has(name('Contents'))) {
    const readable = parts.some((part) => {
      const stream = page.context.lookup(part)
      return stream instanceof PDFRawStream && readStream(stream).data.length > 0
    })
    // Un contenido vacío a propósito está entero.
    if (!readable && !parts.every(isStream)) return 'vacia'
  }
  const resources = inherited(page, 'Resources')
  const drawings = page.context.lookup(resources.value)
  const images = drawings instanceof PDFDict ? (dictAt(drawings, 'XObject')?.values() ?? []) : []
  const notes = page.lookup(name('Annots'))
  const looks = notes instanceof PDFArray ? notes.asArray().map((note, i) => (notes.lookup(i) instanceof PDFDict ? dictOf(notes, i).get(name('AP')) : note)) : [page.get(name('Annots'))]
  const whole = [...parts, ...images].every(isStream) && [resources.value, ...looks].every(isWhole)
  // Toda página cuelga de otro objeto. Si no lo dice, le falta un trozo.
  return whole && page.has(name('Parent')) && !(resources.lost && page.has(name('Contents'))) ? 'entera' : 'incompleta'
}

const dictOf = (list: PDFArray, i: number) => list.lookup(i, PDFDict)

/** Un dato que la página puede tomar de las ramas de las que cuelga, y si alguna de ellas se ha perdido. */
function inherited(page: PDFDict, key: string): { value?: PDFObject; lost: boolean } {
  let node: PDFDict = page
  for (let depth = 0; depth < 64; depth++) {
    const value = node.get(name(key))
    if (value) return { value, lost: false }
    if (!node.has(name('Parent'))) return { lost: false }
    const parent = dictAt(node, 'Parent')
    if (!parent) return { lost: true }
    node = parent
  }
  return { lost: true }
}

/** Cuelga todas las páginas de un árbol nuevo, y cada una con sus propios datos. */
function writeTree(doc: PDFDocument, pages: FoundPage[]): void {
  const { context } = doc
  const tree = context.nextRef()
  for (const { dict } of pages) {
    for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
      const { value } = inherited(dict, key)
      if (value) dict.set(name(key), value)
    }
  }
  for (const { dict } of pages) {
    dict.set(name('Type'), name('Page'))
    dict.set(name('Parent'), tree)
    // Sin medidas válidas, los lectores usan el tamaño carta.
    if (arrayAt(dict, 'MediaBox')?.size() !== 4) dict.set(name('MediaBox'), context.obj([0, 0, 612, 792]))
    dropLostContents(dict)
  }
  context.assign(tree, context.obj({ Type: 'Pages', Count: pages.length, Kids: pages.map(({ ref }) => ref) }))

  let catalog = catalogOf(doc)
  if (!catalog) {
    catalog = context.obj({})
    context.trailerInfo.Root = context.register(catalog)
    for (const [ref, object] of context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFDict)) continue
      if (object.lookup(name('Type')) === name('Outlines')) catalog.set(name('Outlines'), ref)
      else if (arrayAt(object, 'Fields') && (object.has(name('DA')) || object.has(name('DR')))) catalog.set(name('AcroForm'), ref)
    }
    if (!catalog.has(name('AcroForm'))) {
      const fields = new Set(pages.flatMap(({ dict }) => arrayAt(dict, 'Annots')?.asArray() ?? []).flatMap((note) => topField(context.lookup(note), note)))
      if (fields.size > 0) catalog.set(name('AcroForm'), context.obj({ Fields: [...fields] }))
    }
  }
  // Sin su tipo, pdf-lib no lo reconoce.
  catalog.set(name('Type'), name('Catalog'))
  catalog.set(name('Pages'), tree)
}

/** El campo de formulario al que pertenece una casilla de la página. */
function topField(widget: PDFObject | undefined, ref: PDFObject): PDFRef[] {
  if (!isWidget(widget) || !(ref instanceof PDFRef)) return []
  let top = ref
  for (let node = widget, depth = 0; depth < 32; depth++) {
    const [parent, up] = [node.lookup(name('Parent')), node.get(name('Parent'))]
    if (!(parent instanceof PDFDict) || !(up instanceof PDFRef)) break
    ;[node, top] = [parent, up]
  }
  return [top]
}

function dropLostContents(page: PDFDict): void {
  const key = name('Contents')
  const contents = page.lookup(key)
  const kept = (contents instanceof PDFArray ? contents.asArray() : [page.get(key)]).filter((part) => part && page.context.lookup(part) instanceof PDFRawStream)
  if (kept.length === 0) page.delete(key)
  else page.set(key, contents instanceof PDFArray ? page.context.obj(kept as PDFObject[]) : kept[0]!)
}

/** Guarda lo recuperado y lo vuelve a abrir con todas las comprobaciones. */
async function rewrite({ context }: PDFDocument): Promise<PDFDocument> {
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    const old = object instanceof PDFRawStream && object.dict.lookup(name('Type')) === name('ObjStm')
    if (old || object instanceof PDFInvalidObject) context.delete(ref)
  }
  const bytes = await PDFWriter.forContext(context, Infinity).serializeToBuffer()
  try {
    return await openPdf({ id: '', name: '', mime: 'application/pdf', bytes })
  } catch (error) {
    if (error instanceof AppError && error.code === 'memoria') throw error
    throw new AppError('irreparable', { cause: error })
  }
}
