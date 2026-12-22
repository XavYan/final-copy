import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

/** Lee el texto de cada página con PDF.js, una librería distinta de la que crea los PDF. */
export async function textOf(bytes: Uint8Array): Promise<string[]> {
  const task = getDocument({ data: bytes.slice(), verbosity: 0 })
  const doc = await task.promise
  const texts: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    texts.push(items.map((item) => ('str' in item ? item.str : '')).join('').trim())
  }
  await task.destroy()
  return texts
}
