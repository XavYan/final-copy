import { baseName, nameAmong } from '../../core/files'
import { formatPages } from '../../core/pageRanges'
import { openForRender } from '../../core/render'
import type { InputFile, OutputFile, Run, RunContext } from '../../core/types'
import type { JpgOptions } from './index'

const qualities = { normal: { dpi: 150, jpeg: 0.85 }, alta: { dpi: 300, jpeg: 0.92 } }

export const run: Run<JpgOptions> = async (files, { mode, quality }, ctx) => {
  const total = files.reduce((sum, file) => sum + file.pageCount!, 0)
  let done = 0
  const step = () => ctx.progress(++done, total)
  const outputs: OutputFile[] = []
  const warnings: string[] = []
  for (const file of files) {
    const convert = mode === 'paginas' ? pagesOf : imagesOf
    const made = await convert(file, files, quality, { signal: ctx.signal, progress: step })
    outputs.push(...made.files)
    warnings.push(...made.warnings)
  }
  const zipName = files.length === 1 ? `${baseName(files[0]!.name)}_jpg.zip` : 'imagenes.zip'
  return { files: outputs, zipName, warnings }
}

type Convert = (
  file: InputFile,
  all: InputFile[],
  quality: JpgOptions['quality'],
  ctx: RunContext,
) => Promise<{ files: OutputFile[]; warnings: string[] }>

const toFile = (stem: string, number: number, bytes: Uint8Array): OutputFile => {
  return { name: `${stem}_${String(number).padStart(3, '0')}.jpg`, mime: 'image/jpeg', bytes }
}

const pagesOf: Convert = async (file, all, quality, { signal, progress }) => {
  const { dpi, jpeg } = qualities[quality]
  const doc = await openForRender(file)
  try {
    const files: OutputFile[] = []
    const reduced: number[] = []
    for (let page = 1; page <= doc.pageCount; page++) {
      signal.throwIfAborted()
      const image = await doc.toJpg(page, dpi, jpeg)
      if (image.reduced) reduced.push(page)
      files.push(toFile(baseName(file.name), page, image.bytes))
      progress(page, doc.pageCount)
    }
    const name = nameAmong(all, file)
    const warnings: string[] = []
    if (reduced.length === 1) warnings.push(`La página ${reduced[0]} de ${name} es muy grande y sale con menos resolución.`)
    if (reduced.length > 1) warnings.push(`Las páginas ${formatPages(reduced)} de ${name} son muy grandes y salen con menos resolución.`)
    return { files, warnings }
  } finally {
    doc.close()
  }
}

const imagesOf: Convert = async (file, all, quality, { signal, progress }) => {
  const doc = await openForRender(file, { rawImages: true })
  try {
    // La misma imagen puede estar en muchas páginas, como un logotipo.
    let tooBig = false
    let damaged = false
    const found = new Map<string, Uint8Array>()
    for (let page = 1; page <= doc.pageCount; page++) {
      signal.throwIfAborted()
      const inPage = await doc.images(page, qualities[quality].jpeg)
      damaged ||= inPage.damaged
      for (const { key, bytes, reduced } of inPage.images) {
        found.set(key, bytes)
        tooBig ||= reduced
      }
      progress(page, doc.pageCount)
    }
    const stem = `${baseName(file.name)}_imagen`
    const name = nameAmong(all, file)
    const warnings: string[] = []
    if (damaged) warnings.push(`Alguna imagen de ${name} está dañada y no se ha podido extraer.`)
    else if (found.size === 0) warnings.push(all.length === 1 ? 'Este PDF no contiene imágenes.' : `${name} no contiene imágenes.`)
    if (tooBig) warnings.push(`Alguna imagen de ${name} es muy grande y sale con menos resolución.`)
    return {
      files: [...found.values()].map((bytes, i) => toFile(stem, i + 1, bytes)),
      warnings,
    }
  } finally {
    doc.close()
  }
}
