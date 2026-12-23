import type { InputFile } from '../core/types'
import { describe } from './FileList'

/** El archivo con el que se trabaja, en las herramientas que usan uno solo. */
export function CurrentFile({ file, onPick }: { file: InputFile; onPick(): void }) {
  return (
    <div class="current-file">
      <p class="file-name">
        <strong>{file.name}</strong>
        <span>{describe(file)}</span>
      </p>
      <button type="button" class="secondary" onClick={onPick}>
        Cambiar
      </button>
    </div>
  )
}
