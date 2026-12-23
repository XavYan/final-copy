import { encryptPdf } from '../../core/encrypt'
import { baseName, nameAmong } from '../../core/files'
import { isProtected, openPdf } from '../../core/pdf'
import { dropPdfaClaim } from '../../core/pdfa'
import type { OutputFile, Run } from '../../core/types'
import { signatureWarnings } from '../../core/warnings'
import { isRestricted, type ProtectOptions } from './index'

export const run: Run<ProtectOptions> = async (files, options, ctx) => {
  const { print, copy, edit } = options.forbid
  const security = {
    userPassword: options.open.normalize('NFC'),
    ownerPassword: isRestricted(options) ? options.owner.normalize('NFC') : undefined,
    permissions: {
      // Con `true`, pdf-lib solo permite imprimir en baja calidad.
      printing: print ? false : ('highResolution' as const),
      copying: !copy,
      modifying: !edit,
      annotating: !edit,
      fillingForms: !edit,
      documentAssembly: !edit,
      contentAccessibility: true,
    },
  }
  const outputs: OutputFile[] = []
  const warnings: string[] = []
  for (const [i, file] of files.entries()) {
    const name = nameAmong(files, file)
    const doc = await openPdf(file)
    if (await isProtected(file)) warnings.push(`${name} ya estaba protegido. En el resultado solo valen la contraseña y las restricciones nuevas.`)
    warnings.push(...signatureWarnings(doc, name))
    if (dropPdfaClaim(doc)) warnings.push(`${name} deja de cumplir la norma PDF/A, que no permite contraseñas.`)
    const { bytes, lost } = await encryptPdf(doc, security)
    if (lost) warnings.push(`${name} tenía una parte ilegible, que no está en el resultado.`)
    outputs.push({ name: `${baseName(file.name)}_protegido.pdf`, mime: 'application/pdf', bytes })
    ctx.progress(i + 1, files.length)
  }
  return { files: outputs, zipName: 'protegidos.zip', warnings }
}
