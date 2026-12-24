import { useEffect, useRef, useState } from 'preact/hooks'
import { toAppError } from '../core/errors'
import { openIncoming } from '../core/intake'
import type { InputFile } from '../core/types'
import { acceptList, toIncoming } from './FileDrop'

const accept = ['image/jpeg', 'image/png']

/** Un botón para elegir una imagen, que dice cuál hay puesta. */
export function ImageField({ value, onChange }: { value: InputFile | null; onChange(image: InputFile): void }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const reading = useRef(new AbortController())
  useEffect(() => () => reading.current.abort(), [])

  const open = async (files: FileList | null) => {
    const [incoming] = toIncoming(files ?? [])
    if (!incoming) return
    // Si se elige otra antes de acabar, vale la última.
    reading.current.abort()
    const { signal } = (reading.current = new AbortController())
    setError('')
    try {
      const image = await openIncoming(incoming, accept, async () => null, signal)
      if (image && !signal.aborted) onChange(image)
    } catch (cause) {
      if (!signal.aborted) setError(`${incoming.name}: ${toAppError(cause).message}`)
    }
  }

  return (
    <div class="image-field">
      <input
        ref={input}
        type="file"
        hidden
        accept={acceptList(accept)}
        onChange={(event) => {
          void open(event.currentTarget.files)
          event.currentTarget.value = ''
        }}
      />
      {value && <p>{value.name}</p>}
      <button type="button" class="secondary" onClick={() => input.current!.click()}>
        {value ? 'Cambiar la imagen' : 'Elegir una imagen'}
      </button>
      <p class="field-error" role="alert">
        {error}
      </p>
    </div>
  )
}
