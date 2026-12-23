import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { bytesOf, latin1 } from '../../src/core/bytes'

export const pageTexts = [1, 2, 3, 4, 5, 6].map((n) => `Página ${n}`)

/** Seis páginas con sus objetos en el orden en que los escriben muchos programas: cada página con su contenido. */
export async function sample({ compressed = false } = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const text of pageTexts) {
    const page = doc.addPage([300, 400])
    page.drawText(text, { x: 30, y: 340, size: 24, font })
    // Relleno que ocupa, para que se pueda cortar entre dos páginas.
    for (let i = 0; i < 40; i++) page.drawLine({ start: { x: i * 7, y: 20 }, end: { x: (i * 37) % 300, y: 200 }, thickness: 1 })
  }
  return doc.save({ useObjectStreams: compressed })
}

const edit = (change: (text: string) => string) => (bytes: Uint8Array) => bytesOf(change(latin1(bytes)))

/** Los daños de los que se recupera todo. */
export const mendable: Record<string, (bytes: Uint8Array) => Uint8Array> = {
  'startxref equivocado': edit((text) => text.replace(/startxref\s+\d+/, 'startxref\n12')),
  'sin startxref': edit((text) => text.slice(0, text.lastIndexOf('startxref'))),
  'bytes desplazados': edit((text) => text.replace('1 0 obj', '% de más\n1 0 obj')),
  '/Length pequeño': edit((text) => text.replace(/\/Length \d+/g, '/Length 7')),
  '/Length enorme': edit((text) => text.replace(/\/Length \d+/g, '/Length 99999')),
  'sin cabecera': edit((text) => text.slice(text.indexOf('1 0 obj'))),
}

/** Solo con los objetos a la vista. */
export const mendablePlain: typeof mendable = {
  'sin índice': edit((text) => text.slice(0, text.lastIndexOf('xref\n0'))),
  'sin catálogo': edit((text) => text.replace('/Type /Catalog', '/Type /Xatalog')),
  'sin árbol de páginas': edit((text) => text.replace(/\/Type \/Pages/, '/Type /Pagos')),
  'cortado en el índice': edit((text) => text.slice(0, text.lastIndexOf('/Root'))),
}

export const cut = (bytes: Uint8Array, part: number) => bytes.slice(0, Math.round(bytes.length * part))

/** Borra con espacios lo que coincide, sin mover el resto. */
export const erase = (bytes: Uint8Array, pattern: RegExp) =>
  edit((text) => {
    if (!pattern.test(text)) throw new Error('No está lo que se quiere borrar')
    return text.replace(pattern, (found) => ' '.repeat(found.length))
  })(bytes)
