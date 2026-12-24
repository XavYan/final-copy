import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs'

/** Lee el texto de cada página con PDF.js, una librería distinta de la que crea los PDF. */
export async function textOf(bytes: Uint8Array, password = ''): Promise<string[]> {
  const task = getDocument({ data: bytes.slice(), password, verbosity: 0 })
  const doc = await task.promise
  const texts: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    texts.push(items.map((item) => ('str' in item ? item.str : '')).join('').trim())
  }
  await task.destroy()
  return texts
}

/** La numeración propia de cada página, como la enseña un lector. */
export async function labelsOf(bytes: Uint8Array): Promise<string[] | null> {
  const task = getDocument({ data: bytes.slice(), verbosity: 0 })
  const labels = await (await task.promise).getPageLabels()
  await task.destroy()
  return labels
}

/** Dibuja una página con PDF.js y devuelve sus píxeles RGBA. */
export async function pixelsOf(bytes: Uint8Array, pageNumber = 1) {
  const task = getDocument({ data: bytes.slice(), verbosity: 0 })
  const doc = await task.promise
  const page = await doc.getPage(pageNumber)
  const viewport = page.getViewport({ scale: 1 })
  const { canvas, context } = (doc.canvasFactory as any).create(viewport.width, viewport.height)
  await page.render({ canvas, canvasContext: context, viewport }).promise
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height) as ImageData
  await task.destroy()
  return { data, width, height }
}

/** Parte de los píxeles, de 0 a 1, que cambian a simple vista entre dos dibujos. */
export function difference(a: ImageDataLike, b: ImageDataLike): number {
  if (a.width !== b.width || a.height !== b.height) return 1
  let changed = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const max = Math.max(...[0, 1, 2].map((c) => Math.abs(a.data[i + c]! - b.data[i + c]!)))
    if (max > 48) changed++
  }
  return changed / (a.width * a.height)
}

type ImageDataLike = Pick<ImageData, 'data' | 'width' | 'height'>

/** Lo que permite hacer un PDF abierto con esta contraseña, o null si permite todo. */
export async function permissionsOf(bytes: Uint8Array, password = ''): Promise<number[] | null> {
  const task = getDocument({ data: bytes.slice(), password, verbosity: 0 })
  const permissions = await (await task.promise).getPermissions()
  await task.destroy()
  return permissions && [...permissions]
}

/**
 * Dónde empieza un texto en la página tal como se ve, desde abajo a la izquierda,
 * con su tamaño y los grados que está girado.
 */
export async function placeOf(bytes: Uint8Array, pageNumber: number, text: string) {
  const task = getDocument({ data: bytes.slice(), verbosity: 0 })
  const page = await (await task.promise).getPage(pageNumber)
  const viewport = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const places = items.flatMap((item) => {
    if (!('str' in item) || item.str !== text) return []
    const [a, b, c, d, e, f] = Util.transform(viewport.transform, item.transform) as number[]
    const round = (value: number) => Math.round(value * 10) / 10 + 0
    return [{ x: round(e!), y: round(viewport.height - f!), size: round(Math.hypot(c!, d!)), turn: round((Math.atan2(-b!, a!) * 180) / Math.PI) }]
  })
  await task.destroy()
  return places
}
