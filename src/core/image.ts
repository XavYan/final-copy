import type { InputFile } from './types'

export interface PlainImage {
  /** La misma imagen, con los píxeles intactos y sin los datos añadidos: giro, lugar de la foto, animación. */
  bytes: Uint8Array
  /** Cómo hay que girarla (de 1 a 8, según la norma EXIF). */
  orientation: number
}

/**
 * Los móviles guardan los píxeles tal como los ve el sensor y apuntan el giro
 * aparte. Aquí se separa, para que el resultado no dependa de si cada programa lo
 * tiene en cuenta, y de paso no se comparte dónde se hizo la foto.
 */
export function plainImage({ bytes, mime }: Pick<InputFile, 'bytes' | 'mime'>): PlainImage {
  try {
    return mime === 'image/png' ? plainPng(bytes) : plainJpeg(bytes)
  } catch {
    // Datos cortados o sin sentido: que decida quien la abra.
    return { bytes, orientation: 1 }
  }
}

function plainJpeg(bytes: Uint8Array): PlainImage {
  const parts = [bytes.subarray(0, 2)]
  let orientation = 1
  for (const { marker, start, end } of jpegBlocks(bytes)) {
    if (marker === 0xe1 && viewOf(bytes).getUint32(start + 4) === 0x45786966) orientation = readOrientation(bytes.subarray(start + 10, end))
    // APP1 y APP13 llevan los datos de la foto. Los demás pueden hacer falta para los colores.
    if (marker !== 0xe1 && marker !== 0xed) parts.push(bytes.subarray(start, end))
  }
  return { bytes: join(parts), orientation }
}

/** Los bloques de un JPG. El último lleva los píxeles. */
export function* jpegBlocks(bytes: Uint8Array): Generator<{ marker: number; start: number; end: number }> {
  const view = viewOf(bytes)
  for (let start = 2; ; ) {
    // Entre bloques puede haber relleno.
    while (view.getUint8(start) !== 0xff || view.getUint8(start + 1) === 0xff) start++
    const marker = view.getUint8(start + 1)
    const end = marker === 0xda ? endOfJpeg(bytes, start) : start + 2 + view.getUint16(start + 2)
    yield { marker, start, end }
    if (marker === 0xda) return
    start = end
  }
}

/** Dónde acaba la imagen. Algunos móviles pegan detrás otra foto o un vídeo. */
function endOfJpeg(bytes: Uint8Array, scan: number): number {
  let at = scan
  while ((at = bytes.indexOf(0xff, at)) >= 0) {
    const marker = bytes[at + 1]
    if (marker === 0xd9) return at + 2
    // Cero y las marcas de reinicio son parte de los píxeles. Lo demás es un bloque con su longitud.
    if (marker === 0xff) at += 1
    else if (marker === undefined || marker === 0 || (marker >= 0xd0 && marker <= 0xd7)) at += 2
    else at += 2 + (bytes[at + 2]! << 8) + bytes[at + 3]!
  }
  return bytes.length
}

const pngChunks = ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']

function plainPng(bytes: Uint8Array): PlainImage {
  const view = viewOf(bytes)
  const parts = [bytes.subarray(0, 8)]
  let orientation = 1
  for (let at = 8; at < bytes.length; ) {
    const end = at + 12 + view.getUint32(at)
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    if (type === 'eXIf') orientation = readOrientation(bytes.subarray(at + 8, end - 4))
    if (pngChunks.includes(type)) parts.push(bytes.subarray(at, end))
    if (type === 'IEND') break
    at = end
  }
  return { bytes: join(parts), orientation }
}

function readOrientation(exif: Uint8Array): number {
  const view = viewOf(exif)
  try {
    const little = view.getUint16(0) === 0x4949
    const directory = view.getUint32(4, little)
    const count = view.getUint16(directory, little)
    for (let i = 0; i < count; i++) {
      const entry = directory + 2 + i * 12
      if (view.getUint16(entry, little) !== 0x0112) continue
      const value = view.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? value : 1
    }
  } catch {
    // Sin giro que se entienda, se deja como está.
  }
  return 1
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

export function join(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    result.set(part, at)
    at += part.length
  }
  return result
}

type Matrix = [number, number, number, number, number, number]

/**
 * La transformación que coloca una imagen derecha en un recuadro. Parte de una
 * imagen de 1 × 1 y, como en los PDF, el eje vertical va hacia arriba.
 */
export function upright(orientation: number, box: { x: number; y: number; width: number; height: number }): Matrix {
  const { x, y, width: w, height: h } = box
  const matrices: Matrix[] = [
    [w, 0, 0, h, x, y],
    [-w, 0, 0, h, x + w, y],
    [-w, 0, 0, -h, x + w, y + h],
    [w, 0, 0, -h, x, y + h],
    [0, -h, -w, 0, x + w, y + h],
    [0, -h, w, 0, x, y + h],
    [0, h, w, 0, x, y],
    [0, h, -w, 0, x + w, y],
  ]
  return matrices[orientation - 1]!
}

/** Las medidas de una imagen después de enderezarla. */
export function uprightSize(orientation: number, width: number, height: number): [number, number] {
  return orientation > 4 ? [height, width] : [width, height]
}

let queue: Promise<unknown> = Promise.resolve()

/**
 * Abre la imagen en el navegador y la usa. Van de una en una: abierta, una foto de
 * móvil ocupa unas veinte veces más que su archivo.
 */
export function withBitmap<T>(
  file: InputFile,
  use: (bitmap: ImageBitmap, orientation: number) => T,
  signal?: AbortSignal,
): Promise<T> {
  const result = queue.then(async () => {
    signal?.throwIfAborted()
    const { bytes, orientation } = plainImage(file)
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: file.mime }))
    try {
      signal?.throwIfAborted()
      return use(bitmap, orientation)
    } finally {
      bitmap.close()
    }
  })
  queue = result.catch(() => {})
  return result
}

/** Dibuja una imagen derecha en un lienzo que mide como mucho `side` por su lado mayor. */
export function drawUpright(file: InputFile, canvas: HTMLCanvasElement, side: number, signal?: AbortSignal): Promise<void> {
  const [width, height] = file.imageSize!
  const scale = Math.min(1, side / Math.max(width, height))
  const paint = (bitmap: ImageBitmap, orientation: number) => {
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')!
    context.imageSmoothingQuality = 'high'
    const [a, b, c, d, e, f] = upright(orientation, { x: 0, y: 0, width: canvas.width, height: canvas.height })
    // En el lienzo el eje vertical va hacia abajo, al revés que en los PDF.
    context.setTransform(a, -b, -c, d, e + c, canvas.height - f - d)
    context.drawImage(bitmap, 0, 0, 1, 1)
  }
  return withBitmap(file, paint, signal)
}
