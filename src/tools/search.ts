import type { ToolInfo } from '../core/types'

function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

/** Busca en el nombre y las palabras clave, sin distinguir mayúsculas, acentos ni plurales. */
export function searchTools<T extends ToolInfo>(query: string, tools: readonly T[]): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  return tools.filter((tool) => {
    const text = plain(['pdf', tool.name, ...tool.keywords].join(' '))
    return words.every((word) => text.includes(word.replace(/(?<=.)s$/, '')))
  })
}
