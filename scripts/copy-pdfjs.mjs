// PDF.js pide estos archivos cuando un PDF los necesita: letras que no lleva dentro,
// escrituras asiáticas, imágenes JPEG 2000 y perfiles de color. Se sirven desde la propia web.
import { cpSync, rmSync } from 'node:fs'

const target = new URL('../public/pdfjs/', import.meta.url)
rmSync(target, { recursive: true, force: true })
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(new URL(`../node_modules/pdfjs-dist/${folder}/`, import.meta.url), new URL(`${folder}/`, target), { recursive: true })
}
