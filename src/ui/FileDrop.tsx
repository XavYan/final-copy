import type { RefObject } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Incoming } from '../core/intake'
import { Icon, icons } from './Icon'

const extensions: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg,.jpeg',
  'image/png': '.png',
}

export const toIncoming = (files: Iterable<File>): Incoming[] =>
  [...files].map((file) => ({ name: file.name, read: async () => new Uint8Array(await file.arrayBuffer()) }))

/** Lo que se le dice al selector de archivos. Con la extensión además del tipo, porque no todos entienden los dos. */
export const acceptList = (mimes: string[]) => mimes.map((mime) => `${mime},${extensions[mime]}`).join(',')

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

/**
 * Impide que el navegador abra un archivo soltado donde no se espera, que
 * cerraría la web. Se llama una vez, antes de dibujar nada.
 */
export function ignoreStrayDrops(): void {
  addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    event.dataTransfer!.dropEffect = 'none'
  })
  addEventListener('drop', (event) => {
    if (hasFiles(event)) event.preventDefault()
  })
}

interface Props {
  accept: string[]
  multiple: boolean
  /** Hay archivos cargados: el hueco grande ya no se ve, pero se puede seguir arrastrando. */
  loaded: boolean
  disabled: boolean
  inputRef: RefObject<HTMLInputElement | null>
  onFiles(files: Incoming[]): void
}

/** Elige archivos con un botón o arrastrándolos a cualquier parte de la pantalla. */
export function FileDrop({ accept, multiple, loaded, disabled, inputRef, onFiles }: Props) {
  const [over, setOver] = useState(false)

  useEffect(() => {
    if (disabled) return
    const dragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.dataTransfer!.dropEffect = 'copy'
      setOver(true)
    }
    const dragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      setOver(false)
      onFiles(toIncoming(event.dataTransfer!.files))
    }
    addEventListener('dragover', dragOver)
    addEventListener('dragleave', dragLeave)
    addEventListener('drop', drop)
    return () => {
      removeEventListener('dragover', dragOver)
      removeEventListener('dragleave', dragLeave)
      removeEventListener('drop', drop)
      setOver(false)
    }
  }, [disabled, onFiles])

  const pdf = accept.includes('application/pdf')
  const label = pdf ? (multiple ? 'Elegir archivos PDF' : 'Elegir un PDF') : 'Elegir imágenes'
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple={multiple}
        accept={acceptList(accept)}
        onChange={(event) => {
          const input = event.currentTarget
          onFiles(toIncoming(input.files ?? []))
          // Permite volver a elegir el mismo archivo.
          input.value = ''
        }}
      />
      {!loaded && (
        <div class="drop">
          <button type="button" class="primary" disabled={disabled} onClick={() => inputRef.current?.click()}>
            {label}
          </button>
          <p class="drag-hint">O arrástra{pdf ? (multiple ? 'los' : 'lo') : 'las'} hasta aquí</p>
          <p class="privacy">
            <Icon path={icons.lock} size={18} />
            Tus archivos no salen de este dispositivo
          </p>
        </div>
      )}
      {over && (
        <div class="drop-over" aria-hidden="true">
          Suelta aquí para abrir
        </div>
      )}
    </>
  )
}
