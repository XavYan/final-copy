import { PDFArray, PDFBool, PDFDict, PDFHexString, PDFName, PDFNumber, type PDFObject, PDFRawStream, PDFString } from '@cantoo/pdf-lib'
import { isMemoryError } from './errors'
import { jpegBlocks, join } from './image'
import { arrayAt, name } from './objects'
import { plainData, readStream } from './streams'

export type SourceImage =
  | { kind: 'jpeg'; width: number; height: number; bytes: Uint8Array }
  | { kind: 'pixels'; width: number; height: number; rgba: Uint8ClampedArray }

/** null si la imagen no se debe tocar, porque es de una clase que no se sabría volver a guardar igual. */
export function readImage(stream: PDFRawStream): SourceImage | null {
  const { dict } = stream
  const [width, height] = [numberAt(dict, 'Width'), numberAt(dict, 'Height')]
  const isStencil = dict.lookup(name('ImageMask'))
  if (!(width > 0 && height > 0) || (isStencil instanceof PDFBool && isStencil.asBoolean())) return null
  // Una lista de colores transparentes no sobrevive a un cambio de tamaño.
  if (dict.lookup(name('Mask')) instanceof PDFArray) return null
  const soft = dict.lookup(name('SMask'))
  if (soft instanceof PDFRawStream && soft.dict.has(name('Matte'))) return null

  const { filters, params, data, state } = readStream(stream)
  if (state === 'roto') return null
  const space = colorsOf(dict.lookup(name('ColorSpace')))
  if (!space || !isPlainDecode(arrayAt(dict, 'Decode'), space)) return null
  if (filters.length === 1 && (filters[0] === name('DCTDecode') || filters[0] === name('DCT'))) {
    return readJpeg(data, width, height, space, params[0])
  }
  if (filters.length > 0 || numberAt(dict, 'BitsPerComponent') !== 8) return null
  const samples = plainData(stream)
  if (!samples || samples.length < width * height * space.count) return null
  return { kind: 'pixels', width, height, rgba: toRgba(samples, width * height, space) }
}

interface Colors {
  /** Cuántos datos lleva cada píxel. */
  count: 1 | 3
  /** Los colores a los que apuntan los datos, y cuántos datos lleva cada uno. */
  palette?: { table: Uint8Array; count: 1 | 3; last: number }
}

/** Los colores que se ven igual, o casi, en gris o en RGB corriente. */
function colorsOf(space: PDFObject | undefined): Colors | null {
  if (space === name('DeviceGray') || space === name('G')) return { count: 1 }
  if (space === name('DeviceRGB') || space === name('RGB')) return { count: 3 }
  if (!(space instanceof PDFArray) || space.size() === 0) return null
  const kind = space.lookup(0)
  if (space.size() === 1 && kind instanceof PDFName) return colorsOf(kind)
  if (kind === name('CalGray')) return { count: 1 }
  if (kind === name('CalRGB')) return { count: 3 }
  if (kind === name('ICCBased')) return profileColors(space.lookup(1))
  if (kind !== name('Indexed') && kind !== name('I')) return null
  const [base, last, table] = [colorsOf(space.lookup(1)), space.lookup(2), space.lookup(3)]
  const bytes = table instanceof PDFRawStream ? plainData(table) : table instanceof PDFString || table instanceof PDFHexString ? table.asBytes() : undefined
  if (!base || base.palette || !(last instanceof PDFNumber) || !bytes) return null
  // pdf-lib lee mal los saltos de línea de algunos textos, y entonces sobran datos y los colores se corren.
  if (table instanceof PDFString && bytes.length > (last.asNumber() + 1) * base.count) return null
  return { count: 1, palette: { table: bytes, count: base.count, last: last.asNumber() } }
}

/** En qué colores está una imagen leída con `readImage`, si se guarda con tres datos por píxel. */
export function rgbSpaceOf(dict: PDFDict): PDFObject {
  const given = dict.get(name('ColorSpace'))!
  const space = dict.lookup(name('ColorSpace'))
  const colors = colorsOf(space)
  if (colors?.palette) return colors.palette.count === 3 ? (space as PDFArray).get(1) : name('DeviceRGB')
  return colors?.count === 3 ? given : name('DeviceRGB')
}

/** El propio perfil dice en qué colores está. Con tres datos también puede ser Lab. */
function profileColors(profile: PDFObject | undefined): Colors | null {
  if (!(profile instanceof PDFRawStream)) return null
  const header = plainData(profile)?.subarray(16, 20)
  const colors = header && String.fromCharCode(...header)
  const count = numberAt(profile.dict, 'N')
  if (count === 1 && colors === 'GRAY') return { count }
  return count === 3 && colors === 'RGB ' ? { count } : null
}

/** «Decode» cambia lo que significan los datos, salvo que diga lo de siempre. */
function isPlainDecode(decode: PDFArray | undefined, { count, palette }: Colors): boolean {
  if (!decode) return true
  const values = decode.asArray().map((_, i) => decode.lookup(i))
  const top = palette ? 255 : 1
  return values.length === count * 2 && values.every((value, i) => value instanceof PDFNumber && value.asNumber() === (i % 2 === 0 ? 0 : top))
}

function readJpeg(data: Uint8Array, width: number, height: number, space: Colors, params: PDFObject | undefined): SourceImage | null {
  // Los datos de una paleta no son colores.
  if (space.palette || data[0] !== 0xff || data[1] !== 0xd8) return null
  const parts = [data.subarray(0, 2)]
  let adobe = false
  let fits = false
  try {
    for (const { marker, start, end } of jpegBlocks(data)) {
      // De las muchas formas de JPG, los navegadores solo abren estas tres.
      if (marker >= 0xc0 && marker <= 0xc2) {
        const [bits, high, wide, count] = [data[start + 4], data[start + 5]! * 256 + data[start + 6]!, data[start + 7]! * 256 + data[start + 8]!, data[start + 9]]
        fits = bits === 8 && high === height && wide === width && count === space.count
      }
      if (marker === 0xee) adobe = true
      // El giro y los colores de un PDF los dice el PDF. Los datos añadidos a la foto sobran.
      const isExtra = marker === 0xfe || (marker > 0xe0 && marker <= 0xef && marker !== 0xee)
      if (!isExtra) parts.push(data.subarray(start, end))
    }
  } catch (error) {
    if (isMemoryError(error)) throw error
    return null
  }
  // Sin la marca de Adobe, un navegador no sabría que los colores van sin transformar.
  const transform = params instanceof PDFDict ? params.lookup(name('ColorTransform')) : undefined
  const isRaw = space.count === 3 && !adobe && transform instanceof PDFNumber && transform.asNumber() === 0
  return fits && !isRaw ? { kind: 'jpeg', width, height, bytes: join(parts) } : null
}

function toRgba(samples: Uint8Array, pixels: number, { count, palette }: Colors): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(pixels * 4)
  const colors = palette ? palette.table : samples
  const size = palette ? palette.count : count
  for (let i = 0; i < pixels; i++) {
    const at = palette ? Math.min(samples[i]!, palette.last) * size : i * size
    rgba[i * 4] = colors[at]!
    rgba[i * 4 + 1] = colors[size === 3 ? at + 1 : at]!
    rgba[i * 4 + 2] = colors[size === 3 ? at + 2 : at]!
    rgba[i * 4 + 3] = 255
  }
  return rgba
}

function numberAt(dict: PDFDict, key: string): number {
  const value = dict.lookup(name(key))
  return value instanceof PDFNumber ? value.asNumber() : 0
}
