import { compressPdf } from '../../core/compress'
import { baseName, formatSize, nameAmong, uniqueNames } from '../../core/files'
import { canvasCodec } from '../../core/jpegCodec'
import { openPdf, savePdf } from '../../core/pdf'
import type { InputFile, OutputFile, Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { CompressOptions } from './index'

/** Por menos de esto no compensa cambiar el original. */
const worthwhile = 0.98

export const run: Run<CompressOptions> = async (files, { level }, ctx) => {
  const outputs: OutputFile[] = []
  const notes: string[] = []
  const warnings: string[] = []
  /** Los que no se reducen, y el sitio que ocupan en el resultado. */
  const untouched: { name: string; file: InputFile; at: number }[] = []
  const alone = files.length === 1
  for (const [i, file] of files.entries()) {
    if (!alone) ctx.progress(i, files.length)
    const name = nameAmong(files, file)
    const doc = await openPdf(file)
    const { skipped } = await compressPdf(doc, level, canvasCodec, alone ? ctx.progress : () => {})
    const bytes = await savePdf(doc)
    if (skipped > 0) warnings.push(`Alguna imagen de ${name} no se ha podido reducir.`)
    if (bytes.length > file.bytes.length * worthwhile) {
      untouched.push({ name, file, at: outputs.length })
      outputs.push({ name: file.name, mime: file.mime, bytes: file.bytes })
      continue
    }
    const less = Math.floor((1 - bytes.length / file.bytes.length) * 100)
    notes.push(`${name}: de ${formatSize(file.bytes.length)} a ${formatSize(bytes.length)}, un ${less} % menos.`)
    warnings.push(...lossWarnings(file, doc, name))
    outputs.push({ name: `${baseName(file.name)}_comprimido.pdf`, mime: 'application/pdf', bytes })
  }
  if (notes.length === 0) {
    const all = alone ? `No se ha podido reducir ${files[0]!.name}. Conserva tu original.` : 'No se ha podido reducir ninguno de los archivos. Conserva tus originales.'
    return { files: [], warnings: [...warnings, all] }
  }
  const named = uniqueNames(outputs)
  for (const { name, file, at } of untouched) {
    const newName = named[at]!.name
    warnings.push(`No se ha podido reducir ${name}. En el resultado está tal cual${newName === file.name ? '' : `, como ${newName}`}.`)
  }
  return { files: named, zipName: 'comprimidos.zip', notes, warnings }
}
