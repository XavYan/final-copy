import { useState } from 'preact/hooks'
import { formatPages, parsePages } from '../core/pageRanges'
import { TextField } from './TextField'

interface Props {
  label: string
  pageCount: number
  pages: number[]
  error?: string
  /** Mientras lo escrito no se entiende, `pages` no cambia y `error` dice por qué. */
  onChange(pages: number[], error?: string): void
}

/** Caja para escribir páginas como 1,5-8. Se actualiza sola cuando se marcan de otra forma. */
export function PagesField({ label, pageCount, pages, error, onChange }: Props) {
  const [typed, setTyped] = useState<{ text: string; pages: number[] } | null>(null)
  // Lo escrito vale mientras nadie cambie las páginas desde otro sitio.
  const text = typed && (error || typed.pages === pages) ? typed.text : formatPages(pages)

  const type = (next: string) => {
    const read = next.trim() === '' ? { pages: [] } : parsePages(next, pageCount)
    const result = 'error' in read ? pages : read.pages
    setTyped({ text: next, pages: result })
    onChange(result, 'error' in read ? read.error : undefined)
  }

  return <TextField label={label} placeholder="1,5-8" value={text} error={error} onInput={type} />
}
