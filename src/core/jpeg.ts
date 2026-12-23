/**
 * Lee cómo hay que girar una foto (de 1 a 8, según la norma EXIF). Los móviles
 * guardan los píxeles tal como los ve el sensor y apuntan el giro aparte.
 */
export function jpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    for (let at = 2; view.getUint8(at) === 0xff; ) {
      const marker = view.getUint8(at + 1)
      // Aquí empiezan los píxeles.
      if (marker === 0xda) break
      if (marker === 0xe1 && view.getUint32(at + 4) === 0x45786966) return readExif(view, at + 10)
      at += 2 + view.getUint16(at + 2)
    }
  } catch {
    // Datos cortados o sin sentido: se deja como está.
  }
  return 1
}

function readExif(view: DataView, start: number): number {
  const little = view.getUint16(start) === 0x4949
  const directory = start + view.getUint32(start + 4, little)
  const count = view.getUint16(directory, little)
  for (let i = 0; i < count; i++) {
    const entry = directory + 2 + i * 12
    if (view.getUint16(entry, little) !== 0x0112) continue
    const value = view.getUint16(entry + 8, little)
    return value >= 1 && value <= 8 ? value : 1
  }
  return 1
}
