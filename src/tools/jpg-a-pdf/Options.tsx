import { nameAmong } from '../../core/files'
import { upright, withBitmap } from '../../core/image'
import type { InputFile, OptionsProps } from '../../core/types'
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

  const draw = (canvas: HTMLCanvasElement, side: number, signal: AbortSignal) => {
    const scale = Math.min(1, side / Math.max(imageWidth, imageHeight))
    const paint = (bitmap: ImageBitmap, orientation: number) => {
      canvas.width = Math.max(1, Math.round(imageWidth * scale))
      canvas.height = Math.max(1, Math.round(imageHeight * scale))
      const context = canvas.getContext('2d')!
      context.imageSmoothingQuality = 'high'
      const [a, b, c, d, e, f] = upright(orientation, { x: 0, y: 0, width: canvas.width, height: canvas.height })
      // En el lienzo el eje vertical va hacia abajo, al revés que en los PDF.
      context.setTransform(a, -b, -c, d, e + c, canvas.height - f - d)
      context.drawImage(bitmap, 0, 0, 1, 1)
    }
    return withBitmap(file, paint, signal)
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
