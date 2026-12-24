import { type PDFDict, type PDFDocument, PDFNumber, PDFRawStream, type PDFRef } from '@cantoo/pdf-lib'
import { readImage, rgbSpaceOf } from './imageData'
import { imageUses, type Size } from './imageUses'
import type { JpegCodec } from './jpegCodec'
import { name } from './objects'
import { dropUnreachable } from './removePages'
import type { RunContext } from './types'

export type Level = 'baja' | 'recomendada' | 'extrema'

const levels: Record<Level, { dpi: number; quality: number }> = {
  baja: { dpi: 220, quality: 0.82 },
  recomendada: { dpi: 150, quality: 0.72 },
  extrema: { dpi: 96, quality: 0.5 },
}

/** Reduce lo que ocupa el documento. Dice cuántas imágenes se han quedado como estaban por un fallo. */
export async function compressPdf(
  doc: PDFDocument,
  level: Level,
  codec: JpegCodec,
  progress: RunContext['progress'],
): Promise<{ skipped: number }> {
  dropUnreachable(doc)
  const uses = [...imageUses(doc)]
  let skipped = 0
  for (const [i, [ref, size]] of uses.entries()) {
    progress(i, uses.length)
    try {
      await reduceImage(doc, ref, size, level, codec)
    } catch {
      // Una imagen dañada o que no cabe en memoria no impide reducir las demás.
      skipped++
    }
  }
  deflateStreams(doc)
  return { skipped }
}

async function reduceImage({ context }: PDFDocument, ref: PDFRef, size: Size, level: Level, codec: JpegCodec): Promise<void> {
  const stream = context.lookup(ref)
  if (!(stream instanceof PDFRawStream)) return
  const image = readImage(stream)
  const soft = stream.dict.lookup(name('SMask'))
  const mask = soft instanceof PDFRawStream ? readImage(soft) : undefined
  // Si no se sabe qué parte se ve, el color de la que no se ve mancharía los bordes.
  if (mask === null || stream.dict.has(name('Mask'))) return
  if (!image || !(size.width > 0 && size.height > 0)) return
  const { dpi, quality } = levels[level]
  // Sin deformarla: se queda con la resolución justa en el lado que va más apretado.
  const scale = Math.min(1, Math.max((size.width / 72) * dpi / image.width, (size.height / 72) * dpi / image.height))
  const [width, height] = [image.width, image.height].map((side) => Math.max(1, Math.round(side * scale))) as [number, number]
  const jpeg = await codec(image, width, height, quality, mask)

  const dict = stream.dict.clone(context)
  for (const key of ['DecodeParms', 'Decode', 'Length']) dict.delete(name(key))
  dict.set(name('Filter'), name('DCTDecode'))
  dict.set(name('Width'), PDFNumber.of(width))
  dict.set(name('Height'), PDFNumber.of(height))
  dict.set(name('BitsPerComponent'), PDFNumber.of(8))
  dict.set(name('ColorSpace'), rgbSpaceOf(stream.dict))
  // Se vuelve a leer para comprobarla y quitarle lo que haya añadido el navegador.
  const made = readImage(PDFRawStream.of(dict, jpeg))
  if (made?.kind !== 'jpeg') throw new Error('El navegador no ha creado un JPG válido')
  if (made.bytes.length < stream.contents.length * 0.9) context.assign(ref, PDFRawStream.of(dict, made.bytes))
}

/** Comprime sin pérdida lo que estaba sin comprimir. */
function deflateStreams({ context }: PDFDocument): void {
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || !isPlain(object.dict)) continue
    const { contents } = context.flateStream(object.contents)
    if (contents.length >= object.contents.length) continue
    const dict = object.dict.clone(context)
    for (const key of ['DecodeParms', 'Length']) dict.delete(name(key))
    dict.set(name('Filter'), name('FlateDecode'))
    context.assign(ref, PDFRawStream.of(dict, contents))
  }
}

function isPlain(dict: PDFDict): boolean {
  const filter = dict.lookup(name('Filter'))
  const isEmpty = !filter || filter.toString().replace(/\s/g, '') === '[]'
  // Las propiedades se dejan legibles, como pide PDF/A. «F» dice que los datos están en otro archivo.
  return isEmpty && dict.lookup(name('Type')) !== name('Metadata') && !dict.has(name('F'))
}
