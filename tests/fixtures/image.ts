import { createCanvas } from '@napi-rs/canvas'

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

/** Añade a un JPG la orientación, como hacen los móviles. */
export function withOrientation(jpeg: Uint8Array, orientation: number, little = false): Uint8Array {
  const data = new DataView(new ArrayBuffer(36))
  data.setUint16(0, 0xffe1)
  data.setUint16(2, 34)
  data.setUint32(4, 0x45786966)
  data.setUint16(10, little ? 0x4949 : 0x4d4d)
  data.setUint16(12, 42, little)
  data.setUint32(14, 8, little)
  data.setUint16(18, 1, little)
  data.setUint16(20, 0x0112, little)
  data.setUint16(22, 3, little)
  data.setUint32(24, 1, little)
  data.setUint16(28, orientation, little)
  return Uint8Array.from([...jpeg.subarray(0, 2), ...new Uint8Array(data.buffer), ...jpeg.subarray(2)])
}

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
