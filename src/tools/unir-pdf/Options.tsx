import type { OptionsProps } from '../../core/types'
import { FileList } from '../../ui/FileList'
import type { JoinOptions } from './index'

const byName = new Intl.Collator('es', { numeric: true })

export function Options({ files, onFiles, onPick }: OptionsProps<JoinOptions>) {
  return (
    <>
      <section class="desk" aria-label="Archivos">
        <FileList files={files} onReorder={onFiles} onRemove={(file) => onFiles(files.filter((f) => f !== file))} />
      </section>
      <section class="side" aria-label="Ajustes">
        <p>Los archivos se unen de arriba abajo.</p>
        <button type="button" class="secondary" onClick={onPick}>
          Añadir más PDF
        </button>
        <button
          type="button"
          class="secondary"
          disabled={files.length < 2}
          onClick={() => onFiles(files.toSorted((a, b) => byName.compare(a.name, b.name)))}
        >
          Ordenar por nombre
        </button>
      </section>
    </>
  )
}
