import { type PDFContext, PDFArray, PDFDict, PDFDocument, PDFInvalidObject, type PDFName, PDFNumber, type PDFObject, PDFRawStream, PDFRef, PDFStream, PDFWriter } from '@cantoo/pdf-lib'
import { bytesOf, latin1 } from './bytes'
import { AppError, isMemoryError } from './errors'
import { arrayAt, dictAt, isWidget, name, valuesOf } from './objects'
import { lastIndexOf, load, openPdf, removeOldXref, startsObject } from './pdf'
import { traceOf } from './reader'
import { readStream } from './streams'
import type { InputFile } from './types'

export interface Repair {
  doc: PDFDocument
  /** Páginas que decía tener el original, si se sabe. */
  expected: number | null
  /** Páginas del resultado a las que les falta algo, desde 1. */
  incomplete: number[]
  damaged: boolean
  /** Falta algo que no es de ninguna página, como el índice o los adjuntos. */
  outside: boolean
  /** Falta el trozo que dice cuáles son los últimos cambios. */
  unfinished: boolean
  /** No se sabe en qué orden iban todas las páginas. */
  unsorted: boolean
}

/** Rehace un PDF con todo lo que se puede leer de él. Falla con `irreparable` si no queda ninguna página. */
export async function repairPdf(file: InputFile): Promise<Repair> {
  if (!hasObjects(file.bytes)) throw new AppError('irreparable')
  const intact = await openIfIntact(file)
  const unfinished = isUnfinished(file.bytes)
  const doc = intact ?? (await openBroken(file, unfinished))
  const goodIndex = hasGoodIndex(file.bytes) && !traceOf(doc.context).brokenIndex
  if (!goodIndex) findInfo(doc)
  const { shifted, lostIndex } = suspectMisplaced(doc, file.bytes)
  const lost = lossFinder(doc, mendStreams(doc, file.bytes), !intact || shifted || lostIndex)
  const outside = lostOutside(doc, lost)
  const { pages, expected, unsorted } = collectPages(doc, lost)
  const states = pages.map((page) => stateOf(page, lost))
  const incomplete = states.flatMap((state, i) => (state === 'entera' ? [] : [i + 1]))
  if (intact && !outside && !unsorted && incomplete.length === 0 && goodIndex && !shifted && !lostIndex && !unfinished) {
    return { doc, expected: doc.getPageCount(), incomplete, damaged: false, outside, unfinished: false, unsorted: false }
  }

  // Si casi ninguna se lee, lo demás es casualidad: el archivo estaba cifrado y se ha perdido la clave.
  const empty = states.filter((state) => state === 'vacia').length
  if (empty === pages.length || (empty * 2 > pages.length && !states.includes('entera'))) throw new AppError('irreparable')
  writeTree(doc, pages)
  return {
    doc: await rewrite(doc),
    expected: expected === null ? null : Math.max(expected, pages.length),
    incomplete,
    damaged: true,
    outside,
    unfinished: unfinished || lostIndex,
    unsorted,
  }
}

function hasObjects(bytes: Uint8Array): boolean {
  const size = 1 << 20
  for (let at = 0; at < bytes.length; at += size) {
    if (/\d\s+\d+\s+obj\b/.test(latin1(bytes.subarray(at, at + size + 40)))) return true
  }
  return false
}

/** Detrás de la última marca de fin puede quedar una ampliación del documento a medias. */
function isUnfinished(bytes: Uint8Array): boolean {
  const end = lastIndexOf(bytes, '%%EOF')
  if (end < 0) return false
  const tail = latin1(bytes.subarray(end + 5, end + 10_000))
  // También puede quedar solo el comentario de MuPDF, «% Written by», sin acabar la línea.
  return startsObject(tail) || /^\s*% W(r|$)[^\r\n]*$/.test(tail) || hasObjects(bytes.subarray(end + 5))
}

async function openIfIntact(file: InputFile): Promise<PDFDocument | undefined> {
  try {
    return await openPdf(file)
  } catch (error) {
    if (error instanceof AppError && (error.code === 'danado' || error.code === 'no-valido')) return undefined
    throw error
  }
}

async function openBroken(file: InputFile, unfinished: boolean): Promise<PDFDocument> {
  const bytes = withEnds(file.bytes)
  // El final suele quedar a medias, y pdf-lib no sigue si no entiende esa parte.
  const end = lastIndexOf(bytes, 'trailer')
  const attempts = [() => bytes]
  if (end >= 0) attempts.push(() => bytes.slice(0, end))
  if (lastIndexOf(bytes, 'xref') >= 0) attempts.push(() => withoutIndexes(bytes))
  for (const [i, attempt] of attempts.entries()) {
    try {
      const doc = await load({ ...file, bytes: attempt() })
      if (!doc.context.isDecrypted && isEncrypted(doc)) break
      removeOldXref(doc)
      // Sin el final no se sabe cuál es el catálogo bueno, pero siempre es el último.
      if (unfinished || i > 0) useLastCatalog(doc)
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

function useLastCatalog({ context }: PDFDocument): void {
  const { starts } = traceOf(context)
  const catalogs = context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFDict && object.lookup(name('Type')) === name('Catalog'))
  const [last] = catalogs.sort(([a], [b]) => (starts.get(b) ?? 0) - (starts.get(a) ?? 0))
  if (last) context.trailerInfo.Root = last[0]
}

/** El título y el autor, si se ha perdido dónde estaban. */
function findInfo({ context }: PDFDocument): void {
  if (context.lookup(context.trailerInfo.Info)) return
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (object instanceof PDFDict && !object.has(name('Type')) && object.has(name('Producer')) && object.has(name('CreationDate'))) context.trailerInfo.Info = ref
  }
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

/** Si alguno de los índices anteriores no está donde dice el siguiente. Con él se pierde qué se cambió en ese guardado. */
function lacksPrevious(bytes: Uint8Array, shift: number): boolean {
  let index = findIndex(bytes) ?? findIndex(bytes, startxref(bytes) + shift)
  const seen = new Set<number>()
  while (index && !seen.has(index.offset)) {
    seen.add(index.offset)
    const at = index.base + index.offset
    const end = indexOf(bytes, index.packed ? 'stream' : 'startxref', at)
    const text = latin1(bytes.subarray(at, end < 0 ? at + 1000 : end))
    if (index.packed && !/\/XRef\b/.test(text)) return true
    const dict = index.packed ? text : (text.split('trailer')[1] ?? '')
    if (!dict.includes('>>') || /\0{8}/.test(dict)) return true
    // Un índice doble tiene además otro comprimido.
    const [previous, twin] = ['Prev', 'XRefStm'].map((key) => Number(new RegExp(`/${key}\\s+(\\d+)`).exec(dict)?.[1] ?? 0))
    const find = (offset: number) => findIndex(bytes, offset) ?? findIndex(bytes, offset + shift)
    if (twin! > 0 && !find(twin!)) return true
    if (!(previous! > 0)) return false
    index = find(previous!)
  }
  // Si uno remite a sí mismo, es que se ha juntado el principio de un índice con el final de otro.
  return seen.size > 0
}

function indexOf(bytes: Uint8Array, text: string, from: number): number {
  const codes = bytesOf(text)
  let at = bytes.indexOf(codes[0]!, from)
  while (at >= 0 && !codes.every((code, i) => bytes[at + i] === code)) at = bytes.indexOf(codes[0]!, at + 1)
  return at
}

/** Dónde dice el final del archivo que está el índice. */
function startxref(bytes: Uint8Array): number {
  const end = Math.max(lastIndexOf(bytes, 'startxref'), 0)
  return Number(/^startxref\s+(\d+)/.exec(latin1(bytes.subarray(end, end + 40)))?.[1])
}

/** Dónde empieza el último índice, si está donde dice el final del archivo, o el que esté en ese otro sitio. */
function findIndex(bytes: Uint8Array, offset = startxref(bytes)): { base: number; offset: number; packed: boolean } | null {
  if (!(offset > 0)) return null
  // Si hay algo delante de la cabecera, hay quien cuenta desde ella.
  for (const base of [0, Math.max(latin1(bytes.subarray(0, 1024)).indexOf('%PDF-'), 0)]) {
    const text = latin1(bytes.subarray(base + offset, base + offset + 40))
    // Si delante hay otra cifra, apunta a la mitad del número.
    const whole = !/\d/.test(latin1(bytes.subarray(base + offset - 1, base + offset)))
    if (whole && /^\s*\d+\s+\d+\s+obj/.test(text)) return { base, offset, packed: true }
    if (/^\s*xref\s/.test(text)) return { base, offset, packed: false }
  }
  return null
}

/** Si el índice del final apunta bien a los objetos. pdf-lib no lo usa, pero otros lectores sí. */
function hasGoodIndex(bytes: Uint8Array): boolean {
  const index = findIndex(bytes)
  if (!index || index.packed) return index !== null
  const header = latin1(bytes.subarray(0, 1024)).indexOf('%PDF-')
  return [0, header].some((base) => {
    const startsAt = (from: number, title: RegExp) => title.test(latin1(bytes.subarray(base + from, base + from + 40)))
    // Bastan los primeros cien mil objetos.
    const rows = latin1(bytes.subarray(index.base + index.offset, index.base + index.offset + 2_000_000)).split('trailer')[0]!
    let number = 0
    for (const [, first, second, use] of rows.matchAll(/(\d+)\s+(\d+)(?:\s*([nf])\b)?/g)) {
      if (!use) number = Number(first)
      else if (use === 'n' && Number(first) > 0 && !startsAt(Number(first), new RegExp(`^\\s*${number}\\s+${Number(second)}\\s+obj`))) return false
      if (use) number++
    }
    return true
  })
}

/**
 * Muchos programas guardan los objetos comprimidos en grupos. pdf-lib los lee sin mirar si
 * el grupo está estropeado, y si un objeto no se puede leer, se queda con su versión anterior.
 * Tampoco nota que un número estropeado hace pasar un objeto por otro. El índice delata lo segundo y lo tercero.
 * Devuelve si al archivo le faltan o le sobran bytes, que mueven de sitio a los objetos sin estropearlos,
 * y si se ha perdido el índice de los últimos cambios, que es el que dice qué versión es la buena.
 */
function suspectMisplaced({ context }: PDFDocument, bytes: Uint8Array): { shifted: boolean; lostIndex: boolean } {
  const { starts, suspects, listed, brokenIndex } = traceOf(context)
  const objects = context.enumerateIndirectObjects()
  const sound = new Set<number>()
  /** El último grupo en el que aparece cada objeto. */
  const last = new Map<PDFRef, { start: number; whole: boolean }>()
  const groups = objects.filter(([, object]) => object instanceof PDFRawStream && object.dict.lookup(name('Type')) === name('ObjStm'))
  const startOf = (ref: PDFRef) => starts.get(ref) ?? -1
  for (const [ref, group] of groups.sort(([a], [b]) => startOf(a) - startOf(b))) {
    const { data, state } = readStream(group as PDFRawStream)
    const first = (group as PDFRawStream).dict.lookup(name('First'))
    const whole = state !== 'roto' && first instanceof PDFNumber
    if (whole) sound.add(ref.objectNumber)
    // Delante van las parejas de número de objeto y posición.
    const header = latin1(data.subarray(0, first instanceof PDFNumber ? first.asNumber() : 0)).trim().split(/\s+/)
    header.forEach((number, i) => i % 2 === 0 && /^\d+$/.test(number) && last.set(PDFRef.of(Number(number)), { start: startOf(ref), whole }))
  }
  const indexEnd = brokenIndex || findIndex(bytes) === null ? 0 : lastIndexOf(bytes, 'startxref')
  const header = Math.max(latin1(bytes.subarray(0, 1024)).indexOf('%PDF-'), 0)
  const isMisplaced = (found: number, place: number): boolean => {
    // Lo que está antes de donde dice el índice es una versión anterior.
    if (found < place) return true
    // Lo que está después es otro objeto, si ese índice ya podía conocerlo. Algunos apuntan a los espacios de delante.
    return found < indexEnd && found !== place + header && latin1(bytes.subarray(place, Math.min(found, place + 40))).trim() !== ''
  }
  const { shift, lostIndex } = findShift(context, bytes)
  /** Los objetos en su sitio, y el primer sitio a partir del que se han movido. */
  const still: { ref: PDFRef; place: number }[] = []
  let from = Infinity
  const misplaced: PDFRef[] = []
  let located = 0
  for (const [ref] of objects) {
    const { group, offset } = listed.get(ref) ?? {}
    const packed = last.get(ref)
    const alone = starts.get(ref)
    const found = Math.max(packed?.start ?? -1, alone ?? -1)
    if (group !== undefined && !sound.has(group)) suspects.add(ref)
    else if (found < 0 || (found !== alone && !packed?.whole)) suspects.add(ref)
    const place = group === undefined ? offset : starts.get(PDFRef.of(group))
    if (place === undefined) continue
    located++
    if (shift !== 0 && offset !== undefined && found - place === shift) from = Math.min(from, place)
    else if (isMisplaced(found, place)) misplaced.push(ref)
    else if (offset !== undefined) still.push({ ref, place })
  }
  // Si son muchas, puede ser el índice lo que está mal, salvo que acierte su propio sitio y el de algún objeto.
  const reliable = still.length > 0 && (from < Infinity || (shift === 0 && !lostIndex))
  if (reliable || misplaced.length * 2 < located) misplaced.forEach((ref) => suspects.add(ref))
  const shifted = from < Infinity
  // Los bytes que faltan o sobran son del último que sigue en su sitio.
  const hurt = still.filter(({ place }) => shifted && place < from).reduce((last, next) => (next.place > last.place ? next : last), { ref: undefined, place: -1 } as { ref?: PDFRef; place: number })
  const object = hurt.ref && context.lookup(hurt.ref)
  if (hurt.ref && !(object instanceof PDFRawStream && readStream(object).verified)) suspects.add(hurt.ref)
  // Si falta un trozo y nada se ha movido, el trozo acaba en el índice, y se puede haber llevado un guardado entero.
  return { shifted, lostIndex: lostIndex || (shift < -100 && !shifted) || brokenIndex || lacksPrevious(bytes, shift) }
}

/** Cuánto se ha movido el final del archivo porque antes le faltan o le sobran bytes. */
function findShift(context: PDFContext, bytes: Uint8Array): { shift: number; lostIndex: boolean } {
  const { starts, listed } = traceOf(context)
  const end = lastIndexOf(bytes, 'startxref')
  const previous = lastIndexOf(bytes.subarray(0, Math.max(end, 0)), 'startxref')
  const [last, start] = [...starts].reduce((most, next) => (next[1] < end && next[1] > most[1] ? next : most), [undefined, -1] as [PDFRef | undefined, number])
  // Detrás del último índice no puede haber más objetos, ni otro final.
  const tail = latin1(bytes.subarray(Math.max(end, 0), end + 10_000))
  const lostIndex = (end > 0 && [...starts.values()].some((from) => from > end)) || /^startxref\s+\d+\s*%%EOF\s*[^\s%][^]*%%EOF/.test(tail)
  const index = findIndex(bytes)
  if (index) {
    // El índice de un archivo preparado para la web está al principio, y solo se mueve lo de detrás.
    const place = last && listed.get(last)?.offset
    return { shift: place !== undefined && index.offset < place ? start - place : 0, lostIndex }
  }
  // Si el último índice se ha perdido, lo que queda delante no se ha movido.
  const table = lastIndexOf(bytes.subarray(0, Math.max(end, 0)), 'xref')
  const found = table > previous + 'start'.length ? table : start
  const isIndex = found === table || /\/XRef\b/.test(latin1(bytes.subarray(found, found + 1000)).split('stream')[0]!)
  if (found > previous && isIndex) return { shift: found - startxref(bytes), lostIndex }
  return { shift: 0, lostIndex: lostIndex || startxref(bytes) > 0 }
}

/** Vuelve a escribir los contenidos comprimidos que solo se leen en parte. Devuelve a cuáles les falta algo. */
function mendStreams({ context }: PDFDocument, bytes: Uint8Array): Set<PDFObject> {
  const broken = new Set<PDFObject>()
  const cut = lastIndexOf(bytes.subarray(-1024), '%%EOF') < 0
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(name('Type')) === name('ObjStm')) continue
    const { data, filters, params, pending, state, verified } = readStream(object)
    // Lo que no lleva suma de control dice al menos cuánto ocupa. Al descifrar se quitan hasta 32 bytes.
    const length = object.dict.lookup(name('Length'))
    const missing = length instanceof PDFNumber ? length.asNumber() - object.contents.length : 0
    const short = !verified && object.contents.length > 0 && missing > (context.isDecrypted ? 32 : 2)
    // El contenido por el que se cortó el archivo termina igual que él.
    const last = cut && state !== 'roto' && object.contents.length > 0 && endsLike(object.contents, bytes)
    if (state === 'entero' && !last && !short) continue
    let mended = object
    if (state !== 'entero') {
      const packed = context.flateStream(data)
      const dict = object.dict.clone()
      dict.set(name('Filter'), context.obj([name('FlateDecode'), ...filters]))
      const settings = [pending, ...params]
      if (settings.some(Boolean)) dict.set(name('DecodeParms'), context.obj(settings.map((value) => value ?? null) as PDFObject[]))
      else dict.delete(name('DecodeParms'))
      mended = PDFRawStream.of(dict, packed.getContents())
      context.assign(ref, mended)
    }
    if (state !== 'sinCierre' || last || short) broken.add(mended)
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
function collectPages(doc: PDFDocument, lost: LossFinder): { pages: FoundPage[]; expected: number | null; unsorted: boolean } {
  const { context } = doc
  const pages: FoundPage[] = []
  const seen = new Set<PDFObject>()
  let complete = true
  let unsorted = false
  const nodes = context.enumerateIndirectObjects().flatMap(([ref, dict]) => {
    const type = dict instanceof PDFDict && dict.lookup(name('Type'))
    return dict instanceof PDFDict && (type === name('Page') || type === name('Pages')) ? [{ ref, dict }] : []
  })
  /** Las que no se sabe dónde iban, por número de objeto. */
  const rescue = (found: FoundPage[]) => {
    const fresh = found.filter(({ ref }) => !seen.has(ref))
    if (fresh.length > 1 || (fresh.length > 0 && pages.length > 0)) unsorted = true
    fresh.forEach(({ ref }) => visit(ref))
  }

  const visit = (kid: PDFObject): void => {
    const node = context.lookup(kid)
    const kids = node instanceof PDFDict ? arrayAt(node, 'Kids') : undefined
    const branch = !(node instanceof PDFDict) || kids || node.lookup(name('Type')) === name('Pages')
    // Una página puede estar repetida, pero una rama no.
    if (branch && seen.has(kid)) return
    // Una lista que se ha leído mal puede tener las páginas cambiadas.
    if (kids && lost.itself(kid)) unsorted = true
    seen.add(kid)
    if (kids) kids.asArray().forEach(visit)
    else if (branch) {
      // Falta una rama o su lista: sus hijas saben de dónde colgaban.
      complete = false
      rescue(nodes.filter(({ dict }) => dict.get(name('Parent')) === kid))
    } else pages.push({ dict: node as PDFDict, ref: kid instanceof PDFRef ? kid : context.register(node as PDFDict) })
  }

  const root = dictAt(catalogOf(doc), 'Pages')
  if (root) visit(catalogOf(doc)!.get(name('Pages'))!)
  // Las que se quitaron del documento a propósito tienen su rama entera, y no se recuperan.
  if (!root || !complete) rescue(nodes.filter(({ dict }) => !(context.lookup(dict.get(name('Parent'))) instanceof PDFDict)))
  const tops = root ? [root] : nodes.filter(({ dict }) => dict.lookup(name('Type')) === name('Pages') && !dict.has(name('Parent'))).map(({ dict }) => dict)
  const count = tops.length === 1 ? tops[0]!.lookup(name('Count')) : undefined
  return { pages, expected: count instanceof PDFNumber && count.asNumber() > 0 ? count.asNumber() : null, unsorted }
}

function catalogOf({ context }: PDFDocument): PDFDict | undefined {
  const catalog = context.lookup(context.trailerInfo.Root)
  return catalog instanceof PDFDict ? catalog : undefined
}

interface LossFinder {
  /** Si falta el objeto, o se ha leído mal. */
  itself(object: PDFObject | undefined): boolean
  /** Si le falta algo a él o a cualquier cosa que use. */
  within(object: PDFObject | undefined): boolean
  /** Si el archivo no se puede abrir tal como está. */
  damaged: boolean
}

function lossFinder({ context }: PDFDocument, broken: Set<PDFObject>, damaged: boolean): LossFinder {
  const { suspects, listed } = traceOf(context)
  const whole = new Set<PDFObject>()
  const itself = (object: PDFObject | undefined): boolean => {
    if (!object) return false
    const target = context.lookup(object)
    // Un PDF sano puede hablar de algo que nunca existió, o que se borró. Los índices lo dicen.
    if (!target) return object instanceof PDFRef && (listed.size === 0 || (listed.get(object)?.used ?? damaged))
    if (target instanceof PDFInvalidObject || broken.has(target)) return true
    if (object instanceof PDFRef && suspects.has(object)) return true
    // A un contenido sin su final solo le queda el diccionario. Los datos del cifrado también dicen su tamaño.
    return object instanceof PDFRef && target instanceof PDFDict && target.has(name('Length')) && target.has(name('Filter')) && !target.has(name('V'))
  }
  const within = (start: PDFObject | undefined): boolean => {
    if (!start) return false
    const visited = new Set<PDFObject>()
    const waiting = [start]
    while (waiting.length > 0) {
      const object = waiting.pop()!
      if (whole.has(object) || visited.has(object)) continue
      if (itself(object)) return true
      visited.add(object)
      const target = context.lookup(object)
      // Las páginas se miran aparte.
      if (target && !(target instanceof PDFDict && [name('Page'), name('Pages')].includes(target.lookup(name('Type')) as PDFName))) waiting.push(...valuesOf(target))
    }
    visited.forEach((object) => whole.add(object))
    return false
  }
  return { itself, within, damaged }
}

/** Mira todo lo que no cuelga de las páginas: índice, adjuntos, formulario, etiquetas, título… */
function lostOutside(doc: PDFDocument, lost: LossFinder): boolean {
  const { Root, Info } = doc.context.trailerInfo
  const catalog = catalogOf(doc)
  if (!catalog || lost.itself(Root) || lost.within(Info)) return true
  return catalog.entries().some(([key, value]) => key !== name('Pages') && lost.within(value))
}

function stateOf({ ref, dict: page }: FoundPage, lost: LossFinder): 'entera' | 'incompleta' | 'vacia' {
  const lookup = (object: PDFObject | undefined) => page.context.lookup(object)
  const lostStream = (object: PDFObject | undefined) => lost.within(object) || (lookup(object) !== undefined && !(lookup(object) instanceof PDFStream))
  const contents = page.lookup(name('Contents'))
  const parts = contents instanceof PDFArray ? contents.asArray() : [page.get(name('Contents'))]
  const lostPart = parts.some(lostStream)
  if (lostPart) {
    const readable = parts.some((part) => {
      const stream = lookup(part)
      return stream instanceof PDFRawStream && readStream(stream).data.length > 0
    })
    if (!readable) return 'vacia'
  }
  const resources = inherited(page, 'Resources')
  const drawings = lookup(resources.value)
  const images = drawings instanceof PDFDict ? (dictAt(drawings, 'XObject')?.values() ?? []) : []
  const notes = page.lookup(name('Annots'))
  const lostNote = notes instanceof PDFArray
    ? notes.asArray().some((note, i) => lost.itself(note) || (notes.lookup(i) instanceof PDFDict && (lost.within(dictOf(notes, i).get(name('AP'))) || lost.itself(dictOf(notes, i).get(name('Parent'))))))
    : lost.itself(page.get(name('Annots')))
  // Toda página cuelga de otro objeto. Si no lo dice, le falta un trozo.
  const torn = lost.itself(ref) || (lost.damaged && !page.has(name('Parent'))) || (resources.lost && page.has(name('Contents')))
  return lostPart || images.some(lostStream) || lost.within(resources.value) || lostNote || torn ? 'incompleta' : 'entera'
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
    const doc = await openPdf({ id: '', name: '', mime: 'application/pdf', bytes })
    // Se acuerda de si estaba cifrado, para avisar de que ya no lo está.
    doc.context.isDecrypted = context.isDecrypted
    return doc
  } catch (error) {
    if (error instanceof AppError && error.code === 'memoria') throw error
    throw new AppError('irreparable', { cause: error })
  }
}
