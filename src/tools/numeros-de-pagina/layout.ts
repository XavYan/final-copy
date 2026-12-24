import type { Letter } from '../../core/letters'

export interface NumberOptions {
  position: `${'arriba' | 'abajo'}-${'izquierda' | 'centro' | 'derecha'}`
  /** Lo que separa el número del borde, en puntos. */
  margin: 14 | 28 | 42
  first: number
  /** Páginas que se numeran, desde 1. */
  pages: number[]
  /** Por qué no se entiende lo escrito en la caja de las páginas. */
  pagesError?: string
  /** La página 1 es la portada, y no lleva número. */
  cover: boolean
  /** En las páginas pares, el número va al otro lado. */
  facing: boolean
  /** `{n}` es el número de la página, y `{p}` el último. */
  text: string
  letter: Letter
  size: number
  color: string
}

export interface PlacedNumber {
  page: number
  text: string
  /** Dónde empieza el renglón, acaba o tiene el centro, con el origen abajo a la izquierda. */
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
}

/** Lo que miden de alto las mayúsculas, respecto al tamaño de la letra. */
const capHeight = 0.72

export const numberedPages = ({ pages, cover }: Pick<NumberOptions, 'pages' | 'cover'>) =>
  pages.filter((page) => !(cover && page === 1)).sort((a, b) => a - b)

export function numbersFor(options: NumberOptions, sizes: [number, number][]): PlacedNumber[] {
  const { position, margin, first, facing, size } = options
  const [edge, side] = position.split('-') as ['arriba' | 'abajo', 'izquierda' | 'centro' | 'derecha']
  const pages = numberedPages(options)
  const text = options.text.normalize('NFC')
  return pages.map((page, i) => {
    const [width, height] = sizes[page - 1]!
    const y = edge === 'abajo' ? margin : height - margin - size * capHeight
    const values = { n: first + i, p: first + pages.length - 1 }
    const place = { page, text: text.replace(/\{([np])\}/g, (_, key: 'n' | 'p') => String(values[key])), y }
    if (side === 'centro') return { ...place, x: width / 2, anchor: 'middle' }
    const isLeft = (side === 'izquierda') !== (facing && page % 2 === 0)
    return isLeft ? { ...place, x: margin, anchor: 'start' } : { ...place, x: width - margin, anchor: 'end' }
  })
}
