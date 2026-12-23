import { baseName, nameAmong } from '../../core/files'
import { isProtected, openPdf, savePdf } from '../../core/pdf'
import type { OutputFile, Run } from '../../core/types'
import { signatureWarnings } from '../../core/warnings'
import type { UnlockOptions } from './index'

export const run: Run<UnlockOptions> = async (files, _options, ctx) => {
  const outputs: OutputFile[] = []
  const free: string[] = []
  const warnings: string[] = []
  for (const [i, file] of files.entries()) {
    const name = nameAmong(files, file)
    if (await isProtected(file)) {
      // Al guardar un PDF abierto, sale sin contraseña ni restricciones.
      const doc = await openPdf(file)
      warnings.push(...signatureWarnings(doc, name))
      outputs.push({ name: `${baseName(file.name)}_desbloqueado.pdf`, mime: 'application/pdf', bytes: await savePdf(doc) })
    } else {
      free.push(name)
    }
    ctx.progress(i + 1, files.length)
  }
  const rest = outputs.length > 0 ? ' y no está en el resultado' : ''
  warnings.push(...free.map((name) => `${name} no estaba protegido${rest}.`))
  return { files: outputs, zipName: 'desbloqueados.zip', warnings }
}
