import { decodePDFRawStream, PDFArray, PDFDict, type PDFObject, PDFRawStream, UnsupportedEncodingError } from '@cantoo/pdf-lib'
import { isMemoryError } from './errors'
import { name } from './objects'

export interface Reading {
  data: Uint8Array
  /** Compresiones que quedan por quitar, porque pdf-lib no las conoce. */
  filters: PDFObject[]
  params: (PDFObject | undefined)[]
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
  for (const [i, filter] of filters.entries()) {
    const step = PDFDict.withContext(stream.dict.context)
    step.set(name('Filter'), filter)
    if (params[i]) step.set(name('DecodeParms'), params[i])
    let decoded: Uint8Array
    let failed = false
    try {
      decoded = decodePDFRawStream(PDFRawStream.of(step, data)).decode()
    } catch (error) {
      if (isMemoryError(error)) throw error
      // Una compresión que pdf-lib no conoce se copia tal cual, no es un daño.
      if (error instanceof UnsupportedEncodingError) return { data, filters: filters.slice(i), params: params.slice(i), state }
      decoded = decodeStart(step, data)
      failed = true
    }
    if (failed) state = 'roto'
    else if (filter === name('FlateDecode')) {
      const ending = checksumAt(data, decoded)
      if (ending !== 'entero' && state !== 'roto') state = ending
    }
    data = decoded
  }
  return { data, filters: [], params: [], state }
}

/** Lo que se ha llegado a descomprimir antes del fallo. */
function decodeStart(step: PDFDict, data: Uint8Array): Uint8Array {
  const plain = step.clone()
  plain.delete(name('DecodeParms'))
  let decoder: ReturnType<typeof decodePDFRawStream> | undefined
  try {
    decoder = decodePDFRawStream(PDFRawStream.of(plain, data))
    return decoder.decode()
  } catch {
    // pdf-lib no dice hasta dónde ha llegado, pero lo que no ha escrito son ceros.
    const buffer = (decoder as { buffer?: Uint8Array } | undefined)?.buffer ?? new Uint8Array()
    const start = buffer.slice(0, buffer.findLastIndex((byte) => byte !== 0) + 1)
    if (!step.has(name('DecodeParms'))) return start
    const packed = step.context.flateStream(start)
    packed.dict.set(name('DecodeParms'), step.get(name('DecodeParms'))!)
    return decodePDFRawStream(PDFRawStream.of(packed.dict, packed.getContents())).decode()
  }
}

/**
 * pdf-lib no comprueba la suma de control que cierra los datos comprimidos, y si
 * están estropeados devuelve lo que puede. Detrás de ella puede haber algún byte suelto.
 */
function checksumAt(compressed: Uint8Array, decoded: Uint8Array): Reading['state'] {
  const sum = adler32(decoded)
  const end = compressed.slice(-16)
  const view = new DataView(end.buffer)
  if (end.some((_, i) => i + 4 <= end.length && view.getUint32(i) === sum)) return 'entero'
  // Si el último byte parecía un salto de línea, se ha podido perder al leer el archivo.
  const [a, b, c] = end.slice(-3)
  return a === sum >>> 24 && b === ((sum >>> 16) & 255) && c === ((sum >>> 8) & 255) ? 'sinCierre' : 'roto'
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (const byte of bytes) {
    a = (a + byte) % 65521
    b = (b + a) % 65521
  }
  return b * 65536 + a
}
