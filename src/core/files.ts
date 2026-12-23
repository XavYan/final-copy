import { downloadZip } from 'client-zip'
import type { InputFile, OutputFile } from './types'

/** Quita la extensión, pero solo si es de un tipo de archivo que usa la web. */
export function baseName(name: string): string {
  return name.replace(/\.(pdf|jpe?g|png)$/i, '') || 'documento'
}

/** Numera los nombres repetidos. Windows y macOS no distinguen mayúsculas, así que aquí tampoco. */
export function uniqueNames(files: OutputFile[]): OutputFile[] {
  const used = new Set<string>()
  const key = (name: string) => name.normalize('NFC').toLowerCase()
  return files.map((file) => {
    const [, stem, extension] = /^(.+?)(\.[^.]+)?$/s.exec(file.name) ?? [, file.name, '']
    let name = file.name
    for (let n = 2; used.has(key(name)); n++) name = `${stem} (${n})${extension ?? ''}`
    used.add(key(name))
    return { ...file, name }
  })
}

/** El nombre de un archivo y, si hay otro que se llama igual, también cuál es. */
export function nameAmong(files: InputFile[], file: InputFile): string {
  const repeated = files.some((other) => other.id !== file.id && other.name === file.name)
  return repeated ? `${file.name}, archivo ${files.findIndex(({ id }) => id === file.id) + 1}` : file.name
}

const units = ['B', 'kB', 'MB', 'GB']

export function formatSize(bytes: number): string {
  let value = bytes
  let unit = 0
  while (Math.round(value * 10) / 10 >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit++
  }
  return `${value.toLocaleString('es', { maximumFractionDigits: 1 })} ${units[unit]}`
}

export async function zipFiles(files: OutputFile[]): Promise<Uint8Array> {
  const zip = downloadZip(uniqueNames(files).map(({ name, bytes }) => ({ name, input: bytes })))
  return new Uint8Array(await zip.arrayBuffer())
}
