import { decodePDFRawStream, PDFArray, PDFDict, type PDFObject, PDFRawStream, UnsupportedEncodingError } from '@cantoo/pdf-lib'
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
}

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
  // Los datos de las tablas y de muchas imágenes van además restados entre sí. pdf-lib no lo deshace.
  let pending: PDFObject | undefined
  const left = (from: number) => ({ filters: filters.slice(from), params: params.slice(from), pending })
  // Un contenido vacío no necesita nada más.
  if (data.length === 0) return { data, filters: [], params: [], pending, state }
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
      if (error instanceof UnsupportedEncodingError) return { data, state, ...left(i) }
      return { data: new Uint8Array(), state: 'roto', ...left(i + 1) }
    }
    let decoded: Uint8Array
    try {
      decoded = decoder.decode()
      if (filter === name('FlateDecode') && state !== 'roto') {
        const ending = endingOf(data, decoded, decoder)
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
