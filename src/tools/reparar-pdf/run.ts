import { AppError } from '../../core/errors'
import { baseName, nameAmong } from '../../core/files'
import { formatPages } from '../../core/pageRanges'
import { savePdf } from '../../core/pdf'
import { type Repair, repairPdf } from '../../core/repair'
import type { OutputFile, Run } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { RepairOptions } from './index'

export const run: Run<RepairOptions> = async (files, _options, ctx) => {
  const outputs: OutputFile[] = []
  const warnings: string[] = []
  for (const [i, file] of files.entries()) {
    const name = nameAmong(files, file)
    let repair: Repair
    try {
      repair = await repairPdf(file)
    } catch (error) {
      // Uno que no tiene arreglo no impide entregar los demás.
      if (files.length === 1 || !(error instanceof AppError) || error.code !== 'irreparable') throw error
      warnings.push(`${name} no está en el resultado: no se ha podido recuperar ninguna página.`)
      ctx.progress(i + 1, files.length)
      continue
    }
    warnings.push(...describe(repair, name), ...lossWarnings(file, repair.doc, name))
    outputs.push({ name: `${baseName(file.name)}_reparado.pdf`, mime: 'application/pdf', bytes: await savePdf(repair.doc) })
    ctx.progress(i + 1, files.length)
  }
  return { files: outputs, zipName: 'reparados.zip', warnings }
}

function describe({ doc, expected, incomplete, damaged, outside, unfinished, unsorted }: Repair, name: string): string[] {
  if (!damaged) return [`No se han encontrado daños en ${name}. Se ha reconstruido igualmente.`]
  const count = doc.getPageCount()
  const warnings: string[] = []
  if (expected === null) {
    warnings.push(`${count === 1 ? 'Se ha recuperado 1 página' : `Se han recuperado ${count} páginas`} de ${name}. No se sabe cuántas tenía.`)
  } else if (count < expected) {
    warnings.push(`${count === 1 ? 'Se ha recuperado 1' : `Se han recuperado ${count}`} de las ${expected} páginas de ${name}.`)
  }
  if (incomplete.length > 0) {
    const who = incomplete.length === 1 ? 'A la página' : 'A las páginas'
    warnings.push(`${who} ${formatPages(incomplete)} de ${name} ${incomplete.length === 1 ? 'le' : 'les'} falta contenido que no se ha podido recuperar.`)
  }
  if (unsorted) warnings.push(`El orden de las páginas de ${name} puede no ser el original.`)
  if (unfinished) warnings.push(`${name} está incompleto, y puede que falten sus últimos cambios.`)
  if (outside) warnings.push(`${name} puede haber perdido algo que no está en las páginas, como el índice, los adjuntos, el formulario o las etiquetas.`)
  if (warnings.length === 0) warnings.push(`${name} estaba dañado y se ha reparado. Comprueba que está todo.`)
  return warnings
}
