import { useState } from 'preact/hooks'
import { formatPages, parsePages } from '../core/pageRanges'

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

  return (
    <div>
      <label class="field">
        {label}
        <input
          type="text"
          autocomplete="off"
          placeholder="1,5-8"
          value={text}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'paginas-error' : undefined}
          onInput={(event) => type(event.currentTarget.value)}
        />
      </label>
      <p id="paginas-error" class="field-error" role="alert">
        {error}
      </p>
    </div>
  )
}
