import type { OutputFile } from './types'

/** Resultados que pasan de una herramienta a la siguiente. Solo viven en memoria. */
let carried: OutputFile[] = []

export const session = {
  carry(files: OutputFile[]): void {
    carried = files
  },
  /** Los archivos que esperan. Siguen aquí hasta que sale algo de ellos. */
  waiting(): readonly OutputFile[] {
    return carried
  },
  /** Retira los archivos que ya se han usado. Se reconocen por su contenido, que no se copia al abrirlos. */
  use(files: { bytes: Uint8Array }[]): void {
    carried = carried.filter(({ bytes }) => !files.some((file) => file.bytes === bytes))
  },
}
