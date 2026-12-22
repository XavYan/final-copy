import type { OutputFile } from './types'

/** Resultados que pasan de una herramienta a la siguiente. Solo viven en memoria. */
let carried: OutputFile[] = []

export const session = {
  carry(files: OutputFile[]): void {
    carried = files
  },
  /** Los archivos que esperan, sin retirarlos. */
  waiting(): readonly OutputFile[] {
    return carried
  },
  /** Retira los archivos que admite la herramienta. */
  take(accept: string[]): OutputFile[] {
    const taken = carried.filter((file) => accept.includes(file.mime))
    carried = carried.filter((file) => !taken.includes(file))
    return taken
  },
}
