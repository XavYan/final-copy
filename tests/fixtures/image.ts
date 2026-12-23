import { crc32 } from 'node:zlib'
import { createCanvas, loadImage } from '@napi-rs/canvas'

/**
 * Imagen con las esquinas de colores: roja arriba a la izquierda, verde arriba a
 * la derecha, azul abajo a la izquierda y el resto gris, o transparente en PNG.
 */
export function makeImage(type: 'jpeg' | 'png', width = 80, height = 40): Uint8Array {
  const canvas = createCanvas(width, height)
  const context = canvas.getContext('2d')
  if (type === 'jpeg') {
    context.fillStyle = '#888'
    context.fillRect(0, 0, width, height)
  }
  const side = Math.min(width, height) / 2
  for (const [color, x, y] of [['#f00', 0, 0], ['#0f0', width - side, 0], ['#00f', 0, height - side]] as const) {
    context.fillStyle = color
    context.fillRect(x, y, side, side)
  }
  return new Uint8Array(type === 'jpeg' ? canvas.toBuffer('image/jpeg', 95) : canvas.toBuffer('image/png'))
}

/** Los datos EXIF que solo dicen la orientación. */
function exif(orientation: number, little: boolean): Uint8Array {
  const data = new DataView(new ArrayBuffer(26))
  data.setUint16(0, little ? 0x4949 : 0x4d4d)
  data.setUint16(2, 42, little)
  data.setUint32(4, 8, little)
  data.setUint16(8, 1, little)
  data.setUint16(10, 0x0112, little)
  data.setUint16(12, 3, little)
  data.setUint32(14, 1, little)
  data.setUint16(18, orientation, little)
  return new Uint8Array(data.buffer)
}

/** Añade a un JPG la orientación, como hacen los móviles. */
export function withOrientation(jpeg: Uint8Array, orientation: number, little = false): Uint8Array {
  const data = exif(orientation, little)
  const header = [0xff, 0xe1, 0, data.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0]
  return Uint8Array.from([...jpeg.subarray(0, 2), ...header, ...data, ...jpeg.subarray(2)])
}

/** Añade a un PNG un bloque, justo antes de los píxeles. */
export function withChunk(png: Uint8Array, type: string, data: Uint8Array): Uint8Array {
  const chunk = Buffer.alloc(data.length + 12)
  chunk.writeUInt32BE(data.length)
  chunk.write(type, 4, 'latin1')
  chunk.set(data, 8)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), data.length + 8)
  const at = Buffer.from(png).indexOf('IDAT') - 4
  return Uint8Array.from([...png.subarray(0, at), ...chunk, ...png.subarray(at)])
}

export const withPngOrientation = (png: Uint8Array, orientation: number) => withChunk(png, 'eXIf', exif(orientation, false))

type Pixels = { data: ArrayLike<number>; width: number; height: number }

/** El color de un punto, dado de 0 a 1 desde arriba a la izquierda. */
export function colorAt({ data, width, height }: Pixels, x: number, y: number): 'rojo' | 'verde' | 'azul' | 'blanco' | 'gris' {
  const at = (Math.floor(y * height) * width + Math.floor(x * width)) * 4
  const [r, g, b] = [data[at]!, data[at + 1]!, data[at + 2]!]
  if (r > 200 && g > 200 && b > 200) return 'blanco'
  if (r > 200 && g < 80) return 'rojo'
  if (g > 200 && r < 80) return 'verde'
  if (b > 200 && r < 80) return 'azul'
  return 'gris'
}

/** Ancho y alto de un JPG, leídos de su cabecera. */
export function jpegSize(bytes: Uint8Array): [number, number] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 2; ; at += 2 + view.getUint16(at + 2)) {
    const marker = view.getUint16(at)
    if (marker >= 0xffc0 && marker <= 0xffc2) return [view.getUint16(at + 7), view.getUint16(at + 5)]
  }
}

export async function pixelsOfImage(bytes: Uint8Array): Promise<Pixels> {
  const image = await loadImage(Buffer.from(bytes))
  const context = createCanvas(image.width, image.height).getContext('2d')
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, image.width, image.height)
}
