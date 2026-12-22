import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { formatSize } from '../core/files'
import type { InputFile } from '../core/types'
import { Icon, icons } from './Icon'
import { move, useReorder } from './useReorder'

interface Props {
  files: InputFile[]
  onReorder(files: InputFile[]): void
  onRemove(file: InputFile): void
}

type Direction = 'up' | 'down'

export function FileList({ files, onReorder, onRemove }: Props) {
  const list = useRef<HTMLUListElement>(null)
  const moved = useRef<{ id: string; direction: Direction } | null>(null)
  const removed = useRef<number | null>(null)
  const [said, setSaid] = useState('')

  const moveTo = (from: number, to: number) => {
    onReorder(move(files, from, to))
    setSaid(`${files[from]!.name}, posición ${to + 1} de ${files.length}`)
  }
  const drag = useReorder(moveTo)

  // El foco sigue al archivo que se mueve, y en el acto, para poder pulsar muy seguido.
  useLayoutEffect(() => {
    const buttons = (id: string) => [...list.current!.querySelectorAll<HTMLButtonElement>(`[data-file="${id}"] button`)]
    if (moved.current) {
      const [up, down] = buttons(moved.current.id)
      const wanted = moved.current.direction === 'up' ? [up, down] : [down, up]
      wanted.find((button) => button && !button.disabled)?.focus()
      moved.current = null
    }
    if (removed.current !== null) {
      const next = files[Math.min(removed.current, files.length - 1)]
      if (next) buttons(next.id).at(-1)?.focus()
      removed.current = null
    }
  }, [files])

  const step = (index: number, direction: Direction) => {
    moved.current = { id: files[index]!.id, direction }
    moveTo(index, direction === 'up' ? index - 1 : index + 1)
  }

  /** Con dos archivos del mismo nombre, dice también cuál es. */
  const label = (file: InputFile, i: number) => {
    const repeated = files.some((other) => other !== file && other.name === file.name)
    return repeated ? `${file.name}, archivo ${i + 1}` : file.name
  }

  return (
    <>
      <ul class="files" ref={list}>
        {files.map((file, i) => (
          <li key={file.id} data-file={file.id} {...drag(i)}>
            <span class="grip">
              <Icon path={icons.grip} />
            </span>
            <p class="file-name">
              <strong>{file.name}</strong>
              <span>{describe(file)}</span>
            </p>
            <button type="button" class="icon-button" disabled={i === 0} aria-label={`Subir ${label(file, i)}`} onClick={() => step(i, 'up')}>
              <Icon path={icons.up} size={20} />
            </button>
            <button
              type="button"
              class="icon-button"
              disabled={i === files.length - 1}
              aria-label={`Bajar ${label(file, i)}`}
              onClick={() => step(i, 'down')}
            >
              <Icon path={icons.down} size={20} />
            </button>
            <button
              type="button"
              class="icon-button"
              aria-label={`Quitar ${label(file, i)}`}
              onClick={() => {
                removed.current = i
                setSaid(`${file.name} quitado`)
                onRemove(file)
              }}
            >
              <Icon path={icons.remove} size={20} />
            </button>
          </li>
        ))}
      </ul>
      <p class="hidden-text" role="status">
        {said}
      </p>
    </>
  )
}

export function describe(file: InputFile): string {
  const size = formatSize(file.bytes.length)
  if (!file.pageCount) return size
  return `${file.pageCount} ${file.pageCount === 1 ? 'página' : 'páginas'}, ${size}`
}
