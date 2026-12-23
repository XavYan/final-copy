import type { OptionsProps } from '../../core/types'
import { CurrentFile } from '../../ui/CurrentFile'
import { PageGrid, type PageItem } from '../../ui/PageGrid'
import { PagesField } from '../../ui/PagesField'
import type { RemoveOptions } from './index'

export function Options({ files, value, onChange, onPick }: OptionsProps<RemoveOptions>) {
  const file = files[0]!
  const pageCount = file.pageCount!
  const selected = new Set(value.pages)
  const items = Array.from({ length: pageCount }, (_, i): PageItem => {
    return { key: `${file.id}-${i + 1}`, file, page: i + 1, rotate: 0, selected: selected.has(i + 1) }
  })
  const change = (pages: Set<number>) => onChange({ pages: [...pages].sort((a, b) => a - b) })

  return (
    <>
      <section class="desk" aria-label="Páginas. Las marcadas se eliminan">
        <PageGrid
          items={items}
          mark="remove"
          onToggle={({ page }) => {
            if (!selected.delete(page)) selected.add(page)
            change(selected)
          }}
          onRange={(range) => change(new Set([...selected, ...range.map(({ page }) => page)]))}
        />
      </section>
      <section class="side" aria-label="Ajustes">
        <CurrentFile file={file} onPick={onPick} />
        <p>Pulsa las páginas que quieres eliminar, o escríbelas.</p>
        <PagesField
          label="Páginas que se eliminan"
          pageCount={pageCount}
          pages={value.pages}
          error={value.error}
          onChange={(pages, error) => onChange({ pages, error })}
        />
      </section>
    </>
  )
}
