/** Las letras que todo lector de PDF tiene, así que no hace falta guardarlas en el archivo. */
export type Letter = 'helvetica' | 'times' | 'courier'

export const letterNames: [Letter, string][] = [
  ['helvetica', 'Helvetica'],
  ['times', 'Times'],
  ['courier', 'Courier'],
]

/** La parecida que haya en el dispositivo, para la vista previa. */
export const previewFonts: Record<Letter, string> = {
  helvetica: 'Helvetica, Arial, sans-serif',
  times: "Times, 'Times New Roman', serif",
  courier: "Courier, 'Courier New', monospace",
}

/** Lo que tienen además de los caracteres de Europa occidental. */
const extra = new Set('ŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™')

/** Los caracteres de un texto que esas letras no tienen, sin repetir. */
export function missingLetters(text: string): string[] {
  return [...new Set(text.normalize('NFC'))].filter((char) => !/[ -~\u00a0-\u00ff]/.test(char) && !extra.has(char))
}

/** Lo que impide escribir un texto, si hay algo. */
export function letterProblem(text: string): string | undefined {
  const missing = missingLetters(text)
  if (missing.length === 0) return undefined
  return missing.length === 1 ? `La letra no tiene este carácter: ${missing[0]}.` : `La letra no tiene estos caracteres: ${missing.join(' ')}.`
}
