import type { OptionsProps } from '../../core/types'
import { FileList } from '../../ui/FileList'
import type { UnlockOptions } from './index'

export function Options({ files, onFiles, onPick }: OptionsProps<UnlockOptions>) {
  return (
    <>
      <section class="desk" aria-label="Archivos">
        <FileList files={files} onReorder={onFiles} onRemove={(file) => onFiles(files.filter((f) => f !== file))} />
      </section>
      <section class="side" aria-label="Ajustes">
        <p>Se quitan la contraseña y las restricciones de imprimir, copiar o editar.</p>
        <p>Tu original no cambia. Guarda bien la copia, porque cualquiera podrá abrirla.</p>
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
      </section>
    </>
  )
}
