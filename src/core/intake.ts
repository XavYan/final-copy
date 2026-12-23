import { AppError, isMemoryError, toAppError } from './errors'
import { inspectInWorker } from './runner'
import type { InputFile } from './types'

/** Un archivo elegido, arrastrado o traído de otra herramienta. */
export interface Incoming {
  name: string
  read(): Promise<Uint8Array>
}

let lastId = 0

/** Reconoce el tipo por su contenido, porque la extensión puede mentir. */
export function detectType(bytes: Uint8Array): string | null {
  const starts = (...codes: number[]) => codes.every((code, i) => bytes[i] === code)
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) return 'application/pdf'
  return null
}

/** Comprueba que la imagen se puede abrir y da su tamaño ya derecho. */
async function measureImage({ bytes, mime }: InputFile): Promise<[number, number]> {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }))
    const size: [number, number] = [bitmap.width, bitmap.height]
    bitmap.close()
    return size
  } catch (cause) {
    throw new AppError(isMemoryError(cause) ? 'memoria' : 'no-valido', { cause })
  }
}

/**
 * Lee y comprueba un archivo. Si es un PDF con contraseña, la pide las veces que
 * haga falta. Devuelve null si la persona prefiere no abrirlo.
 */
export async function openIncoming(
  incoming: Incoming,
  accept: string[],
  askPassword: (name: string, wrong: boolean) => Promise<string | null>,
  signal: AbortSignal,
): Promise<InputFile | null> {
  let bytes: Uint8Array
  try {
    bytes = await incoming.read()
  } catch (error) {
    throw toAppError(error)
  }
  const mime = detectType(bytes)
  if (!mime || !accept.includes(mime)) throw new AppError('no-valido')
  const file: InputFile = { id: `archivo-${++lastId}`, name: incoming.name, mime, bytes }
  if (mime !== 'application/pdf') return { ...file, imageSize: await measureImage(file) }

  for (;;) {
    let wrong = false
    try {
      const { needsPassword, ...pages } = await inspectInWorker(file, signal)
      if (!needsPassword) return { ...file, ...pages }
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'contrasena') throw error
      wrong = true
    }
    const password = await askPassword(file.name, wrong)
    if (password === null) return null
    file.password = password
  }
}
