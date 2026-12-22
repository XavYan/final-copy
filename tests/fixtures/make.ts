import { degrees, PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import type { InputFile } from '../../src/core/types'

export interface PdfOptions {
  pages: number
  size?: [number, number]
  rotate?: number
  userPassword?: string
  ownerPassword?: string
  /** Añade a la primera página un campo de formulario con este texto escrito. */
  formValue?: string
}

/** Crea un PDF en el que cada página lleva el texto «Página N». */
export async function makePdf(opts: PdfOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let n = 1; n <= opts.pages; n++) {
    const page = doc.addPage(opts.size ?? [300, 400])
    page.drawText(`Página ${n}`, { x: 30, y: page.getHeight() - 60, size: 24, font })
    if (opts.rotate) page.setRotation(degrees(opts.rotate))
  }
  if (opts.formValue !== undefined) {
    const field = doc.getForm().createTextField('campo')
    field.setText(opts.formValue)
    field.addToPage(doc.getPage(0), { x: 30, y: 30, width: 200, height: 30 })
  }
  if (opts.userPassword || opts.ownerPassword) {
    doc.encrypt({ userPassword: opts.userPassword, ownerPassword: opts.ownerPassword })
  }
  return doc.save()
}

let lastId = 0

/** Envuelve unos bytes como si alguien hubiera elegido ese archivo. */
export function file(bytes: Uint8Array, name = 'ejemplo.pdf', mime = 'application/pdf'): InputFile {
  return { id: `f${++lastId}`, name, mime, bytes }
}
