export interface Layout {
  orientation: 'vertical' | 'horizontal'
  size: 'ajustado' | 'a4' | 'carta'
  margin: 0 | 20 | 40
}

export interface Place {
  page: [number, number]
  x: number
  y: number
  width: number
  height: number
}

const papers: Record<'a4' | 'carta', [number, number]> = { a4: [595.28, 841.89], carta: [612, 792] }

/** Los lectores no admiten páginas con más puntos de lado. */
const longestSide = 14_400

/** Sitúa una imagen, medida en píxeles, en su página, en puntos. */
export function place([width, height]: [number, number], { orientation, size, margin }: Layout): Place {
  if (size === 'ajustado') {
    const scale = Math.min(0.75, (longestSide - 2 * margin) / Math.max(width, height))
    const [w, h] = [width * scale, height * scale]
    return { page: [w + 2 * margin, h + 2 * margin], x: margin, y: margin, width: w, height: h }
  }
  const [short, long] = papers[size]
  const page: [number, number] = orientation === 'vertical' ? [short, long] : [long, short]
  const scale = Math.min((page[0] - 2 * margin) / width, (page[1] - 2 * margin) / height)
  const [w, h] = [width * scale, height * scale]
  return { page, x: (page[0] - w) / 2, y: (page[1] - h) / 2, width: w, height: h }
}
