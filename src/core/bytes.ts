/** Texto con un carácter por byte, y al revés. */

/** No sirve TextDecoder('latin1'), que en realidad usa windows-1252 y cambia algunos bytes. */
export function latin1(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return text
}

export const bytesOf = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0))
