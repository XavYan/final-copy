import { PDFDocument } from '@cantoo/pdf-lib'
import { appendFile } from '../../core/appendFile'
import { nameAmong } from '../../core/files'
import { savePdf } from '../../core/pdf'
import type { Run } from '../../core/types'
import type { JoinOptions } from './index'

export const run: Run<JoinOptions> = async (files, { order }, ctx) => {
  const sorted = order.map((id) => {
    const file = files.find((f) => f.id === id)
    if (!file) throw new Error(`Falta el archivo ${id}`)
    return file
  })
  const joined = await PDFDocument.create()
  const warnings: string[] = []
  for (const [i, file] of sorted.entries()) {
    warnings.push(...(await appendFile(joined, file, undefined, nameAmong(files, file))))
    ctx.progress(i + 1, sorted.length)
  }
  return {
    files: [{ name: 'unido.pdf', mime: 'application/pdf', bytes: await savePdf(joined) }],
    warnings,
  }
}
