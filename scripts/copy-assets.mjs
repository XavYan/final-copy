// PDF.js pide estos archivos cuando un PDF los necesita: letras que no lleva dentro,
// escrituras asiáticas, imágenes JPEG 2000 y perfiles de color. Se sirven desde la propia web.
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const target = new URL('../public/pdfjs/', import.meta.url)
rmSync(target, { recursive: true, force: true })
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(new URL(`../node_modules/pdfjs-dist/${folder}/`, import.meta.url), new URL(`${folder}/`, target), { recursive: true })
}

// Las licencias piden que su texto acompañe a lo que se publica.
const packages = ['@cantoo/pdf-lib', 'fflate', 'culori', 'node-html-better-parser', 'html-entities', 'client-zip', 'preact', 'pdfjs-dist', '@fontsource-variable/hanken-grotesk']
const texts = packages.map((name) => {
  const folder = new URL(`../node_modules/${name}/`, import.meta.url)
  const license = readdirSync(folder).find((entry) => /^licen[cs]e/i.test(entry))
  return `${name}\n\n${readFileSync(new URL(license, folder), 'utf8').trim()}\n`
})
writeFileSync(new URL('../public/licencias.txt', import.meta.url), texts.join(`\n${'-'.repeat(72)}\n\n`))
