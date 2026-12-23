import { PDFDocument } from '@cantoo/pdf-lib'
import { openForCopy } from '../../core/appendFile'
import { appendPages } from '../../core/copy'
import { baseName } from '../../core/files'
import { formatPages, pagesIn } from '../../core/pageRanges'
import { openPdf, savePdf } from '../../core/pdf'
import { arrangePages } from '../../core/removePages'
import type { InputFile, OutputFile, Run, RunContext } from '../../core/types'
import { lossWarnings } from '../../core/warnings'
import type { SplitValue } from './index'
import { planSplit } from './plan'

export const run: Run<SplitValue> = async ([file], options, ctx) => {
  const base = baseName(file!.name)
  const { pieces, warnings } =
    options.mode === 'tamano'
      ? await splitBySize(file!, options.maxBytes, ctx)
      : await splitByPlan(file!, planSplit(options, file!.pageCount!), ctx)
  const merged = 'merge' in options && options.merge
  return {
    files: pieces.map(({ pages, bytes }): OutputFile => {
      return { name: `${base}_${merged ? 'dividido' : formatPages(pages)}.pdf`, mime: 'application/pdf', bytes }
    }),
    zipName: `${base}_dividido.zip`,
    warnings,
  }
}

interface Split {
  pieces: { pages: number[]; bytes: Uint8Array }[]
  warnings: string[]
}

const toIndices = (pages: number[]) => pages.map((page) => page - 1)

async function build(source: PDFDocument, pages: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  await appendPages(doc, source, toIndices(pages))
  return savePdf(doc)
}

async function splitByPlan(file: InputFile, groups: number[][], ctx: RunContext): Promise<Split> {
  const [only] = groups
  // Si sale un solo PDF no hace falta copiar nada, y conserva sus campos y su índice lateral.
  if (groups.length === 1 && new Set(only).size === only!.length) {
    const doc = await openPdf(file)
    const warnings = lossWarnings(file, doc)
    arrangePages(doc, toIndices(only!))
    const bytes = await savePdf(doc)
    ctx.progress(1, 1)
    return { pieces: [{ pages: only!, bytes }], warnings }
  }
  const { doc, warnings } = await openForCopy(file, toIndices(groups.flat()))
  const pieces: Split['pieces'] = []
  for (const pages of groups) {
    pieces.push({ pages, bytes: await build(doc, pages) })
    ctx.progress(pieces.length, groups.length)
  }
  return { pieces, warnings }
}

async function splitBySize(file: InputFile, maxBytes: number, ctx: RunContext): Promise<Split> {
  // Al volver a guardarlo puede ocupar menos, y entonces no hace falta dividirlo.
  const whole = await splitByPlan(file, [pagesIn([1, file.pageCount!])], { ...ctx, progress() {} })
  if (whole.pieces[0]!.bytes.length <= maxBytes) return whole
  const { doc, warnings } = await openForCopy(file)
  const total = doc.getPageCount()
  const tooBig: number[] = []
  const pieces: Split['pieces'] = []
  // El primer intento supone que todas las páginas pesan igual, y los siguientes, que el resto se parece a lo anterior.
  let guess = Math.ceil((total * maxBytes) / file.bytes.length)
  for (let first = 1; first <= total; ) {
    const longest = await longestThatFits(doc, first, total, maxBytes, guess)
    if (longest.bytes.length > maxBytes) tooBig.push(first)
    pieces.push(longest)
    guess = longest.pages.length
    first += guess
    ctx.progress(first - 1, total)
  }
  if (tooBig.length === 1) warnings.push(`La página ${tooBig[0]} supera por sí sola el tamaño máximo.`)
  if (tooBig.length > 1) warnings.push(`Las páginas ${formatPages(tooBig)} superan por sí solas el tamaño máximo.`)
  return { pieces, warnings }
}

/** Busca por bisección el tramo más largo que cabe. Si no cabe ni una página, la devuelve sola. */
async function longestThatFits(doc: PDFDocument, first: number, total: number, maxBytes: number, guess: number) {
  const attempt = async (count: number) => {
    const pages = pagesIn([first, first + count - 1])
    return { pages, bytes: await build(doc, pages) }
  }
  let best = await attempt(1)
  if (best.bytes.length > maxBytes) return best
  let tooMany = total - first + 2
  let count = guess
  while (tooMany - best.pages.length > 1) {
    count = Math.min(Math.max(count, best.pages.length + 1), tooMany - 1)
    const next = await attempt(count)
    if (next.bytes.length <= maxBytes) best = next
    else tooMany = count
    // Hasta conocer un tramo demasiado largo, se avanza doblando.
    const limited = tooMany <= total - first + 1
    count = limited ? Math.floor((best.pages.length + tooMany) / 2) : best.pages.length * 2
  }
  return best
}
