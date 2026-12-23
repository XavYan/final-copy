import type { InputFile, OptionsProps } from '../../core/types'
import { nameAmong } from '../../core/files'
import { LazyCanvas } from '../../ui/LazyCanvas'
import { Segments } from '../../ui/Segments'
import { SortableGrid } from '../../ui/SortableGrid'
import { move } from '../../ui/useReorder'
import type { ImagesOptions } from './index'
import { type Layout, place } from './layout'

export function Options({ files, value, onChange, onFiles, onPick }: OptionsProps<ImagesOptions>) {
  return (
    <>
      <section class="side" aria-label="Ajustes">
        <Segments
          legend="Tamaño de página"
          value={value.size}
          options={[['a4', 'A4'], ['carta', 'Carta'], ['ajustado', 'Ajustado']]}
          onChange={(size) => onChange({ ...value, size })}
        />
        {value.size === 'ajustado' ? (
          <p>Cada página tendrá la forma de su imagen.</p>
        ) : (
          <Segments
            legend="Orientación"
            value={value.orientation}
            options={[['vertical', 'Vertical'], ['horizontal', 'Horizontal']]}
            onChange={(orientation) => onChange({ ...value, orientation })}
          />
        )}
        <Segments
          legend="Margen"
          value={value.margin}
          options={[[0, 'Ninguno'], [20, 'Pequeño'], [40, 'Grande']]}
          onChange={(margin) => onChange({ ...value, margin })}
        />
        {files.length > 1 && (
          <label class="check">
            <input type="checkbox" checked={value.merge} onChange={(event) => onChange({ ...value, merge: event.currentTarget.checked })} />
            Juntarlas en un solo PDF
          </label>
        )}
        <button type="button" class="secondary" onClick={onPick}>
          Añadir más imágenes
        </button>
      </section>
      <section class="desk" aria-label="Imágenes">
        <SortableGrid
          label="Imágenes"
          empty=""
          items={files.map((file) => {
            const title = nameAmong(files, file)
            return {
              key: file.id,
              title,
              object: title,
              thumbnail: <Sheet file={file} layout={value} />,
              caption: <span class="source">{file.name}</span>,
            }
          })}
          onMove={(from, to) => onFiles(move(files, from, to))}
          onRemove={(index) => onFiles(files.filter((_, i) => i !== index))}
        />
      </section>
    </>
  )
}

/** Enseña cómo quedará la imagen en su página. */
function Sheet({ file, layout }: { file: InputFile; layout: Layout }) {
  const [imageWidth, imageHeight] = file.imageSize!
  const { page: [width, height], x, y, ...image } = place([imageWidth, imageHeight], layout)
  const percent = (part: number, total: number) => `${(part / total) * 100}%`
  const longest = Math.max(width, height)

  const draw = async (canvas: HTMLCanvasElement, side: number, signal: AbortSignal) => {
    const bitmap = await createImageBitmap(new Blob([file.bytes as BlobPart], { type: file.mime }))
    try {
      signal.throwIfAborted()
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')!
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    } finally {
      bitmap.close()
    }
  }

  return (
    <span class="sheet" style={{ width: percent(width, longest), height: percent(height, longest) }}>
      <LazyCanvas
        draw={draw}
        source={[file, layout.size, layout.orientation]}
        style={{ width: '100%', height: '100%' }}
        boxStyle={{
          inset: 'auto',
          left: percent(x, width),
          bottom: percent(y, height),
          width: percent(image.width, width),
          height: percent(image.height, height),
        }}
      />
    </span>
  )
}
