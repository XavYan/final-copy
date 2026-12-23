import { decodePDFRawStream, type PDFDocument, PDFRawStream, PDFRef } from '@cantoo/pdf-lib'
import { bytesOf, latin1 } from './bytes'
import { name } from './objects'

/**
 * Quita de los datos XMP que el documento cumple la norma PDF/A, y nada más.
 * Devuelve si lo decía.
 */
export function dropPdfaClaim({ catalog, context }: PDFDocument): boolean {
  const metadata = catalog.lookup(name('Metadata'))
  if (!(metadata instanceof PDFRawStream)) return false
  const before = readable(metadata)
  // Un carácter por byte: así lo demás queda intacto, esté escrito como esté.
  let xml = before
  for (const [, prefix] of before.matchAll(/xmlns:([\w.-]+)\s*=\s*["']http:\/\/www\.aiim\.org\/pdfa\/ns\/id\/?["']/g)) {
    const property = `${prefix!.replace(/\W/g, '\\$&')}:\\w+`
    xml = xml
      .replace(new RegExp(`<(${property})(\\s[^>]*)?(/>|>[^<]*</\\1\\s*>)`, 'g'), '')
      .replace(new RegExp(`\\s${property}\\s*=\\s*("[^"]*"|'[^']*')`, 'g'), '')
  }
  if (xml === before) return false
  const dict = metadata.dict.clone()
  dict.delete(name('Filter'))
  dict.delete(name('DecodeParms'))
  const clean = PDFRawStream.of(dict, bytesOf(xml))
  const ref = catalog.get(name('Metadata'))
  if (ref instanceof PDFRef) context.assign(ref, clean)
  else catalog.set(name('Metadata'), context.register(clean))
  return true
}

function readable(stream: PDFRawStream): string {
  try {
    return latin1(decodePDFRawStream(stream).decode())
  } catch {
    // Si no se puede leer, tampoco lo leerá quien compruebe la norma.
    return ''
  }
}
