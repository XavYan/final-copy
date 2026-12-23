import type { OptionsProps } from '../../core/types'
import { FileList } from '../../ui/FileList'
import type { RepairOptions } from './index'

export function Options({ files, onFiles, onPick }: OptionsProps<RepairOptions>) {
  return (
    <>
      <section class="desk" aria-label="Archivos">
        <FileList files={files} onReorder={onFiles} onRemove={(file) => onFiles(files.filter((f) => f !== file))} />
      </section>
      <section class="side" aria-label="Ajustes">
        <p>Se crea una copia nueva con todo lo que se pueda leer del original.</p>
        <p>No siempre se puede recuperar todo. Al terminar sabrás si falta algo.</p>
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
      </section>
    </>
  )
}
