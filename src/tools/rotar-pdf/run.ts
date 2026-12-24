import { degrees } from '@cantoo/pdf-lib'
import { baseName, nameAmong } from '../../core/files'
import { rotationOf } from '../../core/frame'
import { openPdf, savePdf } from '../../core/pdf'
import type { OutputFile, Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { TurnOptions } from './index'

export const run: Run<TurnOptions> = async (files, { turns }, ctx) => {
  const outputs: OutputFile[] = []
  const warnings: string[] = []
  for (const [i, file] of files.entries()) {
    const added = turns[file.id] ?? []
    if (added.some(Boolean)) {
      const doc = await openPdf(file)
      warnings.push(...lossWarnings(file, doc, nameAmong(files, file)))
      doc.getPages().forEach((page, n) => {
        if (added[n]) page.setRotation(degrees((rotationOf(page) + added[n]) % 360))
      })
      outputs.push({ name: `${baseName(file.name)}_rotado.pdf`, mime: 'application/pdf', bytes: await savePdf(doc) })
    } else {
      warnings.push(`${nameAmong(files, file)} no está en el resultado porque no has girado ninguna de sus páginas.`)
    }
    ctx.progress(i + 1, files.length)
  }
  return { files: outputs, zipName: 'rotados.zip', warnings }
}
