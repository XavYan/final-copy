import { PDFArray, PDFName, type PDFObject, PDFRawStream } from '@cantoo/pdf-lib'
import { plainData } from './streams'

export type Matrix = readonly [number, number, number, number, number, number]
/** De lo que dibuja una página, lo que dice dónde queda y a qué tamaño. */
export type Step = { do: 'q' | 'Q' } | { do: 'cm'; matrix: Matrix } | { do: 'Do'; name: PDFName }

/** Los trozos de una página se leen como uno solo, y entre dos hay siempre una separación. */
export function pageSteps(
  contents: PDFObject | undefined,
  stepsOf: (stream: PDFObject | undefined) => Step[] | undefined = (stream) => {
    const data = stream instanceof PDFRawStream ? plainData(stream) : undefined
    return data && readSteps(data)
  },
): Step[] | undefined {
  if (!contents) return []
  if (!(contents instanceof PDFArray)) return stepsOf(contents)
  const parts = contents.asArray().map((_, i) => contents.lookup(i))
  if (parts.length === 1) return stepsOf(parts[0])
  const texts = parts.map((part) => (part instanceof PDFRawStream ? plainData(part) : undefined))
  const joined: number[] = []
  let size = 0
  for (const text of texts) {
    if (!text) return undefined
    joined.push(size)
    size += text.length + 1
  }
  const all = new Uint8Array(size).fill(0x20)
  texts.forEach((text, i) => all.set(text!, joined[i]))
  return readSteps(all)
}

const isSpace = (byte: number | undefined) => byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09 || byte === 0x0c || byte === 0
const isDelimiter = (byte: number) => '()<>[]{}/%'.includes(String.fromCharCode(byte))

/** Lee un contenido y se queda con lo que mueve o dibuja. Se salta enteros los textos y las imágenes escritas dentro. */
export function readSteps(data: Uint8Array): Step[] {
  const steps: Step[] = []
  /** Lo último que se ha escrito antes de la orden: números, o el nombre de un dibujo. */
  let numbers: number[] = []
  let named: PDFName | undefined
  let at = 0
  while (at < data.length) {
    const byte = data[at]!
    if (isSpace(byte)) at++
    else if (byte === 0x25) at = endOfLine(data, at)
    else if (byte === 0x28) at = endOfText(data, at)
    else if (byte === 0x3c && data[at + 1] !== 0x3c) at = after(data, 0x3e, at)
    else if (byte === 0x2f) {
      const end = endOfWord(data, at + 1)
      named = PDFName.of(wordAt(data, at + 1, end))
      at = end
    } else if (isDelimiter(byte)) at++
    else {
      const end = endOfWord(data, at)
      const word = wordAt(data, at, end)
      at = end
      if (/^[-+.\d]/.test(word)) {
        numbers.push(Number.parseFloat(word.replace(/^([-+])[-+]+/, '$1')) || 0)
        continue
      }
      if (word === 'q' || word === 'Q') steps.push({ do: word })
      else if (word === 'cm' && numbers.length >= 6) steps.push({ do: 'cm', matrix: numbers.slice(-6) as unknown as Matrix })
      else if (word === 'Do' && named) steps.push({ do: 'Do', name: named })
      else if (word === 'ID') at = endOfInlineImage(data, at)
      numbers = []
      named = undefined
    }
  }
  return steps
}

const wordAt = (data: Uint8Array, from: number, to: number) => String.fromCharCode(...data.subarray(from, Math.min(to, from + 1000)))

function endOfWord(data: Uint8Array, from: number): number {
  let at = from
  while (at < data.length && !isSpace(data[at]) && !isDelimiter(data[at]!)) at++
  return at
}

function endOfLine(data: Uint8Array, from: number): number {
  let at = from
  while (at < data.length && data[at] !== 0x0a && data[at] !== 0x0d) at++
  return at
}

function after(data: Uint8Array, byte: number, from: number): number {
  const at = data.indexOf(byte, from)
  return at < 0 ? data.length : at + 1
}

/** Un texto puede llevar paréntesis dentro, sueltos con una barra delante o por parejas. */
function endOfText(data: Uint8Array, from: number): number {
  let depth = 0
  for (let at = from; at < data.length; at++) {
    const byte = data[at]
    if (byte === 0x5c) at++
    else if (byte === 0x28) depth++
    else if (byte === 0x29 && --depth === 0) return at + 1
  }
  return data.length
}

/** Los píxeles pueden contener por casualidad las letras del final, «EI», pero detrás no vendría texto. */
function endOfInlineImage(data: Uint8Array, from: number): number {
  let first: number | undefined
  for (let at = data.indexOf(0x45, from); at >= 0; at = data.indexOf(0x45, at + 1)) {
    const end = at + 2
    if (data[at + 1] !== 0x49 || (end < data.length && !isSpace(data[end]))) continue
    if (data.subarray(end, end + 20).every((byte) => (byte >= 0x20 && byte < 0x7f) || (isSpace(byte) && byte !== 0))) return end
    first ??= end
  }
  return first ?? data.length
}
