import type { OptionsProps } from '../../core/types'
import { FileList } from '../../ui/FileList'
import type { CompressOptions } from './index'

const levels = [
  { level: 'baja', label: 'Baja: para imprimir' },
  { level: 'recomendada', label: 'Recomendada: para enviar y ver en pantalla' },
  { level: 'extrema', label: 'Extrema: ocupa lo mínimo, pero se nota' },
] as const

export function Options({ files, value, onChange, onFiles, onPick }: OptionsProps<CompressOptions>) {
  return (
    <>
      <section class="desk" aria-label="Archivos">
        <FileList files={files} onReorder={onFiles} onRemove={(file) => onFiles(files.filter((f) => f !== file))} />
      </section>
      <section class="side" aria-label="Ajustes">
        <fieldset class="choices">
          <legend>Compresión</legend>
          {levels.map(({ level, label }) => (
            <label key={level}>
              <input type="radio" name="nivel" checked={value.level === level} onChange={() => onChange({ level })} />
              {label}
            </label>
          ))}
        </fieldset>
        <p>Se reducen las imágenes. Un PDF que solo tiene texto apenas cambia.</p>
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
      </section>
    </>
  )
}
