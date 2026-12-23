import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { formatSize } from '../../core/files'
import { parseRanges } from '../../core/pageRanges'
import type { OptionsProps } from '../../core/types'
import { CurrentFile } from '../../ui/CurrentFile'
import { PageGrid, PlanGrid } from '../../ui/PageGrid'
import { PagesField } from '../../ui/PagesField'
import { TextField } from '../../ui/TextField'
import type { SplitValue } from './index'
import { planSplit } from './plan'

type Mode = SplitValue['mode']

const tabs: { label: string; modes: Mode[] }[] = [
  { label: 'Rango', modes: ['rangos', 'cada'] },
  { label: 'Páginas', modes: ['paginas'] },
  { label: 'Tamaño', modes: ['tamano'] },
]

/** Con otro archivo se empieza de cero. */
export function Options(props: OptionsProps<SplitValue>) {
  return <SplitForm key={props.files[0]!.id} {...props} />
}

function SplitForm({ files, value, onChange, onPick }: OptionsProps<SplitValue>) {
  const file = files[0]!
  const pageCount = file.pageCount!
  // Lo elegido en cada modo se conserva al cambiar de pestaña.
  const [kept, setKept] = useState<{ [M in Mode]: Extract<SplitValue, { mode: M }> }>({
    rangos: { mode: 'rangos', ranges: [], merge: false },
    cada: { mode: 'cada', every: 0 },
    paginas: { mode: 'paginas', pages: [], merge: false },
    tamano: { mode: 'tamano', maxBytes: 0 },
  })
  const [texts, setTexts] = useState({ rangos: '', cada: '', tamano: '' })
  const change = (next: SplitValue) => {
    setKept((before) => ({ ...before, [next.mode]: next }))
    onChange(next)
  }
  const open = (mode: Mode) => {
    // La caja de páginas no guarda lo que no se entiende, así que su error tampoco vuelve.
    onChange(mode === 'paginas' ? { ...kept.paginas, error: undefined } : kept[mode])
  }
  const type = (next: SplitValue & { mode: keyof typeof texts }, text: string) => {
    setTexts((before) => ({ ...before, [next.mode]: text }))
    change(next)
  }
  const marked = new Set(value.mode === 'paginas' ? value.pages : [])
  const groups = value.mode === 'tamano' || value.error ? [] : planSplit(value, pageCount)

  return (
    <>
      <section class="side" aria-label="Ajustes">
        <CurrentFile file={file} onPick={onPick} />
        <fieldset class="tabs">
          <legend class="hidden-text">Cómo se divide</legend>
          {tabs.map(({ label, modes }) => (
            <label key={label}>
              <input type="radio" name="pestana" checked={modes.includes(value.mode)} onChange={() => open(modes[0]!)} />
              {label}
            </label>
          ))}
        </fieldset>
        {(value.mode === 'rangos' || value.mode === 'cada') && (
          <fieldset class="choices">
            <legend class="hidden-text">Tipo de rango</legend>
            <label>
              <input type="radio" name="rango" checked={value.mode === 'rangos'} onChange={() => open('rangos')} />
              Rangos a medida
            </label>
            <label>
              <input type="radio" name="rango" checked={value.mode === 'cada'} onChange={() => open('cada')} />
              Cada varias páginas
            </label>
          </fieldset>
        )}
        {value.mode === 'rangos' && (
          <>
            <TextField
              label="Rangos, separados por comas"
              placeholder="1-3,4-10"
              value={texts.rangos}
              error={value.error}
              onInput={(text) => {
                const read = text.trim() === '' ? { ranges: [] } : parseRanges(text, pageCount)
                const { merge } = value
                type(
                  'error' in read
                    ? { mode: 'rangos', ranges: value.ranges, merge, error: read.error }
                    : { mode: 'rangos', ranges: read.ranges, merge },
                  text,
                )
              }}
            />
            <Merge checked={value.merge} onChange={(merge) => change({ ...value, merge })} />
          </>
        )}
        {value.mode === 'cada' && (
          <TextField
            label="Páginas en cada PDF"
            inputMode="numeric"
            placeholder="2"
            value={texts.cada}
            error={value.error}
            onInput={(text) => {
              const ok = /^\s*\d*\s*$/.test(text)
              type({ mode: 'cada', every: ok ? Number(text) : 0, error: ok ? undefined : 'Escribe un número, como 2.' }, text)
            }}
          />
        )}
        {value.mode === 'paginas' && (
          <>
            <PagesField
              label="Páginas que se extraen"
              pageCount={pageCount}
              pages={value.pages}
              error={value.error}
              onChange={(pages, error) => change({ ...value, pages, error })}
            />
            <Merge checked={value.merge} onChange={(merge) => change({ ...value, merge })} />
          </>
        )}
        {value.mode === 'tamano' && (
          <TextField
            label="Tamaño máximo de cada PDF, en MB"
            inputMode="decimal"
            placeholder="10"
            value={texts.tamano}
            error={value.error}
            onInput={(text) => {
              const ok = /^\s*(\d+([.,]\d*)?|[.,]\d+)?\s*$/.test(text)
              const maxBytes = ok ? toBytes(Number(text.replace(',', '.'))) : 0
              type({ mode: 'tamano', maxBytes, error: ok ? undefined : 'Escribe un número, como 2,5.' }, text)
            }}
          />
        )}
        <p role="status">{summary(value, groups.length, file.bytes.length)}</p>
      </section>
      <section class="desk" aria-label={value.mode === 'paginas' ? 'Páginas. Las marcadas se extraen' : 'Páginas'}>
        {value.mode === 'paginas' ? (
          <PageGrid
            items={Array.from({ length: pageCount }, (_, i) => {
              return { key: String(i), file, page: i + 1, rotate: 0, selected: marked.has(i + 1) }
            })}
            mark="keep"
            onToggle={({ page }) => {
              const pages = value.pages.includes(page) ? value.pages.filter((p) => p !== page) : [...value.pages, page]
              change({ mode: 'paginas', merge: value.merge, pages: pages.sort((a, b) => a - b) })
            }}
            onRange={(range) => {
              const pages = new Set([...value.pages, ...range.map(({ page }) => page)])
              change({ mode: 'paginas', merge: value.merge, pages: [...pages].sort((a, b) => a - b) })
            }}
          />
        ) : (
          <PlanGrid file={file} groups={groups} />
        )}
      </section>
    </>
  )
}

/** De megas a bytes. Lo que no llega a un byte cuenta como uno, para distinguirlo de una caja vacía. */
const toBytes = (megas: number) => (megas > 0 ? Math.max(1, Math.round(megas * 1_000_000)) : 0)

function summary(value: SplitValue, count: number, size: number): ComponentChildren {
  if (value.mode === 'tamano') return `El documento ocupa ${formatSize(size)}. Al terminar sabrás cuántos PDF salen.`
  // Con todas las páginas en un PDF no hay nada que dividir, y el botón ya lo explica.
  if (count === 0 || (value.mode === 'cada' && count === 1)) return ''
  return count === 1 ? 'Saldrá 1 PDF.' : `Saldrán ${count} PDF.`
}

function Merge({ checked, onChange }: { checked: boolean; onChange(next: boolean): void }) {
  return (
    <label class="check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} />
      Juntarlo todo en un solo PDF
    </label>
  )
}
