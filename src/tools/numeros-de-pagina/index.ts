import { letterProblem } from '../../core/letters'
import type { InputFile, ToolDef } from '../../core/types'
import { infoOf } from '../info'
import { numberedPages, type NumberOptions } from './layout'

export const limits = { first: [0, 99_999], size: [6, 72], text: 100 } as const

const pagesOf = (file: InputFile | undefined) => Array.from({ length: file?.pageCount ?? 0 }, (_, i) => i + 1)

const defaults = ([file]: InputFile[]): NumberOptions => ({
  position: 'abajo-centro',
  margin: 28,
  first: 1,
  pages: pagesOf(file),
  cover: false,
  facing: false,
  text: '{n}',
  letter: 'helvetica',
  size: 11,
  color: '#17212b',
})

const isWithin = (value: number, [min, max]: readonly [number, number]) => Number.isInteger(value) && value >= min && value <= max

function validate(options: NumberOptions): string | null {
  if (options.pagesError) return 'Corrige las páginas escritas.'
  if (!isWithin(options.first, limits.first)) return 'Corrige el primer número.'
  if (!isWithin(options.size, limits.size)) return 'Corrige el tamaño de la letra.'
  if (!options.text.includes('{n}')) return 'Incluye {n} en el texto, que es donde va el número.'
  if (options.text.length > limits.text) return `El texto puede tener ${limits.text} caracteres como máximo.`
  const problem = letterProblem(options.text)
  if (problem) return problem
  return numberedPages(options).length === 0 ? 'No queda ninguna página que numerar.' : null
}

export const numerosDePagina: ToolDef<NumberOptions> = {
  ...infoOf('numeros-de-pagina'),
  accept: ['application/pdf'],
  minFiles: 1,
  maxFiles: 1,
  runsIn: 'worker',
  actionLabel: 'Numerar y descargar',
  defaults,
  // Con otro archivo se conserva el estilo, pero no al empezar de cero.
  adapt: (options, files) => (files.length > 0 ? { ...options, pages: pagesOf(files[0]), pagesError: undefined } : defaults([])),
  validate,
  loadRun: async () => (await import('./run')).run,
  loadOptions: async () => (await import('./Options')).Options,
}
