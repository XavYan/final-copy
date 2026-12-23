import { decodePDFRawStream, PDFArray, PDFDict, PDFNumber, type PDFObject, PDFRawStream, UnsupportedEncodingError } from '@cantoo/pdf-lib'
import { isMemoryError } from './errors'
import { name } from './objects'

export interface Reading {
  data: Uint8Array
  /** Compresiones que quedan por quitar, porque pdf-lib no las conoce. */
  filters: PDFObject[]
  params: (PDFObject | undefined)[]
  /** Los ajustes de la última compresión quitada, que también dicen cómo están colocados los datos. */
  pending: PDFObject | undefined
  /** «sinCierre»: está todo, pero le faltan los últimos bytes, que solo sirven de control. */
  state: 'entero' | 'sinCierre' | 'roto'
  /** Si lo confirma una suma de control. Sin ella no se puede saber si está todo. */
  verified: boolean
}

/** Las demás compresiones de la norma, y las abreviaturas que escriben algunos programas. */
const otherFilters = 'DCTDecode JPXDecode CCITTFaxDecode JBIG2Decode Crypt DCT CCF Fl LZW A85 AHx RL'.split(' ')

/** Descomprime un contenido paso a paso. Si está estropeado, da lo que se puede leer. */
export function readStream(stream: PDFRawStream): Reading {
  const list = (key: string) => {
    const value = stream.dict.lookup(name(key))
    return value instanceof PDFArray ? value.asArray().map((_, i) => value.lookup(i)) : value ? [value] : []
  }
  const params = list('DecodeParms')
  const filters = list('Filter').filter((filter) => filter !== undefined)
  let data = stream.contents
  let state: Reading['state'] = 'entero'
  let verified = false
  // Los datos de las tablas y de muchas imágenes van además restados entre sí. pdf-lib no lo deshace.
  let pending: PDFObject | undefined
  const left = (from: number) => ({ filters: filters.slice(from), params: params.slice(from), pending, verified })
  // Un contenido vacío no necesita nada más.
  if (data.length === 0) return { data, state, ...left(filters.length) }
  for (const [i, filter] of filters.entries()) {
    const step = PDFDict.withContext(stream.dict.context)
    step.set(name('Filter'), filter)
    if (params[i]) step.set(name('DecodeParms'), params[i])
    let decoder: Decoder
    try {
      decoder = decodePDFRawStream(PDFRawStream.of(step, data)) as unknown as Decoder
    } catch (error) {
      if (isMemoryError(error)) throw error
      // Una compresión que pdf-lib no conoce se copia tal cual, no es un daño.
      if (error instanceof UnsupportedEncodingError && otherFilters.some((known) => filter === name(known))) return { data, state, ...left(i) }
      return { data: new Uint8Array(), state: 'roto', ...left(i + 1) }
    }
    let decoded: Uint8Array
    try {
      decoded = decoder.decode()
      if (filter === name('FlateDecode') && state !== 'roto') {
        const ending = endingOf(data, decoded, decoder)
        verified = ending === 'entero'
        if (ending !== 'entero') state = ending
      }
    } catch (error) {
      if (isMemoryError(error)) throw error
      state = 'roto'
      // pdf-lib no dice hasta dónde ha llegado, pero lo que no ha escrito son ceros.
      const buffer = decoder.buffer ?? new Uint8Array()
      decoded = buffer.slice(0, buffer.findLastIndex((byte) => byte !== 0) + 1)
    }
    pending = params[i]
    data = decoded
  }
  return { data, state, ...left(filters.length) }
}

/** Los datos de un contenido ya colocados, o nada si van de una forma que no se sabe leer. */
export function plainData(stream: PDFRawStream): Uint8Array | undefined {
  const { data, filters, pending, state } = readStream(stream)
  return filters.length > 0 || state === 'roto' ? undefined : undoPredictor(data, pending)
}

/** Muchos programas guardan cada fila como la diferencia con la anterior, porque así ocupa menos. */
export function undoPredictor(data: Uint8Array, settings: PDFObject | undefined): Uint8Array | undefined {
  const setting = (key: string, normal: number) => {
    const value = settings instanceof PDFDict ? settings.lookup(name(key)) : undefined
    return value instanceof PDFNumber ? value.asNumber() : normal
  }
  const predictor = setting('Predictor', 1)
  if (predictor === 1) return data
  const [colors, bits] = [setting('Colors', 1), setting('BitsPerComponent', 8)]
  const row = Math.ceil((colors * bits * setting('Columns', 1)) / 8)
  const pixel = Math.max(1, (colors * bits) >> 3)
  if (predictor === 2) {
    if (bits !== 8) return undefined
    const result = data.slice()
    for (let i = 0; i < result.length; i++) if (i % row >= pixel) result[i] = result[i]! + result[i - pixel]!
    return result
  }
  // Cada fila lleva delante un byte que dice con qué se ha restado.
  const rows = Math.ceil(data.length / (row + 1))
  const result = new Uint8Array(rows * row)
  for (let y = 0; y < rows; y++) {
    const from = y * (row + 1)
    const to = y * row
    const kind = data[from]
    for (let x = 0; x < row && from + 1 + x < data.length; x++) {
      const left = x >= pixel ? result[to + x - pixel]! : 0
      const up = y > 0 ? result[to + x - row]! : 0
      const corner = y > 0 && x >= pixel ? result[to + x - row - pixel]! : 0
      const guess = kind === 1 ? left : kind === 2 ? up : kind === 3 ? (left + up) >> 1 : kind === 4 ? paeth(left, up, corner) : 0
      result[to + x] = data[from + 1 + x]! + guess
    }
  }
  return result
}

function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)]
  return a <= b && a <= c ? left : b <= c ? up : corner
}

/** Lo que pdf-lib no declara de quien descomprime. */
type Decoder = { decode(): Uint8Array; buffer?: Uint8Array; codeSize: number; stream: { pos: number } }

/**
 * pdf-lib no comprueba la suma de control que cierra los datos comprimidos, y si
 * están estropeados devuelve lo que puede. Detrás de ella puede haber algún byte suelto.
 */
function endingOf(compressed: Uint8Array, decoded: Uint8Array, { stream, codeSize }: Decoder): Reading['state'] {
  const sum = adler32(decoded)
  const expected = [sum >>> 24, (sum >>> 16) & 255, (sum >>> 8) & 255, sum & 255]
  const end = compressed.length - 4
  const at = stream.pos - (codeSize >> 3)
  for (const from of [at, ...Array.from({ length: 13 }, (_, i) => end - i)]) {
    if (from >= 0 && from <= end && expected.every((byte, i) => compressed[from + i] === byte)) return 'entero'
  }
  // Hay programas que no la escriben, y el último byte se pierde al leer si parecía un salto de línea.
  const rest = compressed.subarray(at)
  return rest.length < 4 && rest.every((byte, i) => byte === expected[i]) ? 'sinCierre' : 'roto'
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  // Dividir solo de vez en cuando es mucho más rápido, y hasta 5552 bytes no se pierde precisión.
  for (let at = 0; at < bytes.length; at += 5552) {
    const end = Math.min(at + 5552, bytes.length)
    for (let i = at; i < end; i++) {
      a += bytes[i]!
      b += a
    }
    a %= 65521
    b %= 65521
  }
  return b * 65536 + a
}
