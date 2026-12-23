import type { OptionsProps } from '../../core/types'
import { FileList } from '../../ui/FileList'
import { Segments } from '../../ui/Segments'
import type { JpgOptions } from './index'

export function Options({ files, value, onChange, onFiles, onPick }: OptionsProps<JpgOptions>) {
  return (
    <>
      <section class="desk" aria-label="Archivos">
        <FileList files={files} onReorder={onFiles} onRemove={(file) => onFiles(files.filter((f) => f !== file))} />
      </section>
      <section class="side" aria-label="Ajustes">
        <fieldset class="choices">
          <legend>Qué se convierte</legend>
          <label>
            <input type="radio" name="modo" checked={value.mode === 'paginas'} onChange={() => onChange({ ...value, mode: 'paginas' })} />
            Cada página en un JPG
          </label>
          <label>
            <input type="radio" name="modo" checked={value.mode === 'imagenes'} onChange={() => onChange({ ...value, mode: 'imagenes' })} />
            Solo las imágenes que contiene
          </label>
        </fieldset>
        <Segments
          legend="Calidad"
          value={value.quality}
          options={[['normal', 'Normal'], ['alta', 'Alta']]}
          onChange={(quality) => onChange({ ...value, quality })}
        />
        <p>{value.quality === 'normal' ? 'Para ver en pantalla y enviar.' : 'Para imprimir. Ocupa más.'}</p>
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
      </section>
    </>
  )
}
