import { useState } from 'preact/hooks'
import { formatSize } from '../core/files'
import type { InputFile } from '../core/types'
import { Icon, icons } from './Icon'
import { move, useArrange, useReorder } from './useReorder'

interface Props {
  files: InputFile[]
  onReorder(files: InputFile[]): void
  onRemove(file: InputFile): void
}

export function FileList({ files, onReorder, onRemove }: Props) {
  const [said, setSaid] = useState('')
  const moveTo = (from: number, to: number) => {
    onReorder(move(files, from, to))
    setSaid(`${files[from]!.name}, posición ${to + 1} de ${files.length}`)
  }
  const drag = useReorder(moveTo)
  const { list, step, remove } = useArrange(files.map((file) => file.id), moveTo, (index) => {
    setSaid(`${files[index]!.name} quitado`)
    onRemove(files[index]!)
  })

  const label = (file: InputFile) => nameAmong(files, file)

  return (
    <>
      <ul class="files" ref={list}>
        {files.map((file, i) => (
          <li key={file.id} data-key={file.id} {...drag(i)}>
            <span class="grip">
              <Icon path={icons.grip} />
            </span>
            <p class="file-name">
              <strong>{file.name}</strong>
              <span>{describe(file)}</span>
            </p>
            <button type="button" class="icon-button" disabled={i === 0} aria-label={`Subir ${label(file)}`} onClick={() => step(i, -1)}>
              <Icon path={icons.up} size={20} />
            </button>
            <button
              type="button"
              class="icon-button"
              disabled={i === files.length - 1}
              aria-label={`Bajar ${label(file)}`}
              onClick={() => step(i, 1)}
            >
              <Icon path={icons.down} size={20} />
            </button>
            <button type="button" class="icon-button" aria-label={`Quitar ${label(file)}`} onClick={() => remove(i)}>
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

/** El nombre de un archivo y, si hay otro que se llama igual, también cuál es. */
export function nameAmong(files: InputFile[], file: InputFile): string {
  const repeated = files.some((other) => other.id !== file.id && other.name === file.name)
  return repeated ? `${file.name}, archivo ${files.findIndex(({ id }) => id === file.id) + 1}` : file.name
}

export function describe(file: InputFile): string {
  const size = formatSize(file.bytes.length)
  if (!file.pageCount) return size
  return `${file.pageCount} ${file.pageCount === 1 ? 'página' : 'páginas'}, ${size}`
}
