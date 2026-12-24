import { useEffect, useState } from 'preact/hooks'
import { drawUpright } from '../../core/image'
import { letterProblem, previewFonts } from '../../core/letters'
import type { InputFile, OptionsProps } from '../../core/types'
import { ColorField } from '../../ui/ColorField'
import { CurrentFile } from '../../ui/CurrentFile'
import { ImageField } from '../../ui/ImageField'
import { LetterField } from '../../ui/LetterField'
import { NumberField } from '../../ui/NumberField'
import { PreviewGrid } from '../../ui/PageGrid'
import { PagesField } from '../../ui/PagesField'
import { PositionPicker } from '../../ui/PositionPicker'
import { Segments } from '../../ui/Segments'
import { TextField } from '../../ui/TextField'
import { limits, markProblem } from './index'
import { baseline, markSize, placeMarks, type WatermarkOptions } from './layout'

const positions: [WatermarkOptions['position'], string][] = [
  ['arriba-izquierda', 'Arriba a la izquierda'],
  ['arriba-centro', 'Arriba en el centro'],
  ['arriba-derecha', 'Arriba a la derecha'],
  ['centro-izquierda', 'En medio a la izquierda'],
  ['centro-centro', 'En el centro'],
  ['centro-derecha', 'En medio a la derecha'],
  ['abajo-izquierda', 'Abajo a la izquierda'],
  ['abajo-centro', 'Abajo en el centro'],
  ['abajo-derecha', 'Abajo a la derecha'],
]

export function Options({ files, value, onChange, onPick }: OptionsProps<WatermarkOptions>) {
  const file = files[0]!
  const change = (next: Partial<WatermarkOptions>) => onChange({ ...value, ...next })

  return (
    <>
      <section class="side" aria-label="Ajustes">
        <CurrentFile file={file} onPick={onPick} />
        <Segments
          legend="Marca"
          options={[['texto', 'Texto'], ['imagen', 'Imagen']]}
          value={value.kind}
          onChange={(kind) => change({ kind })}
        />
        {value.kind === 'texto' ? (
          <>
            <TextField
              label="Texto"
              value={value.text}
              maxLength={limits.text}
              error={letterProblem(value.text)}
              onInput={(text) => change({ text })}
            />
            <LetterField value={value.letter} onChange={(letter) => change({ letter })} />
            <NumberField
              key="letra"
              label="Tamaño de la letra"
              value={value.size}
              limits={limits.size}
              onChange={(size) => change({ size })}
            />
            <ColorField label="Color" value={value.color} onChange={(color) => change({ color })} />
          </>
        ) : (
          <>
            <ImageField value={value.image} onChange={(image) => change({ image })} />
            <NumberField
              key="imagen"
              label="Ancho, en % de la página"
              value={value.width}
              limits={limits.width}
              onChange={(width) => change({ width })}
            />
          </>
        )}
        <label class="check">
          <input type="checkbox" checked={value.mosaic} onChange={(event) => change({ mosaic: event.currentTarget.checked })} />
          Mosaico: repetirla por toda la página
        </label>
        {!value.mosaic && (
          <PositionPicker legend="Posición" options={positions} value={value.position} onChange={(position) => change({ position })} />
        )}
        <Segments
          legend="Transparencia"
          options={[[1, 'Nada'], [0.75, '25 %'], [0.5, '50 %'], [0.25, '75 %']]}
          value={value.opacity}
          onChange={(opacity) => change({ opacity })}
        />
        <Segments
          legend="Giro"
          options={[[0, '0°'], [45, '45°'], [90, '90°'], [180, '180°'], [270, '270°']]}
          value={value.turn}
          onChange={(turn) => change({ turn })}
        />
        <Segments
          legend="Respecto a lo que tiene la página"
          options={[['encima', 'Encima'], ['debajo', 'Debajo']]}
          value={value.layer}
          onChange={(layer) => change({ layer })}
        />
        {value.layer === 'debajo' && <p>En páginas escaneadas o con fondo, la marca puede quedar tapada.</p>}
        <PagesField
          key={file.id}
          label="Páginas con marca"
          pageCount={file.pageCount!}
          pages={value.pages}
          error={value.pagesError}
          onChange={(pages, pagesError) => change({ pages, pagesError })}
        />
      </section>
      <Preview file={file} value={value} />
    </>
  )
}

function Preview({ file, value }: { file: InputFile; value: WatermarkOptions }) {
  const picture = usePicture(value.image)
  const text = value.text.normalize('NFC')
  const pages = new Set(value.pages)
  // Con algo mal escrito no se sabe qué saldría.
  const isReady = markProblem(value) === null && !value.pagesError
  const textWidth = isReady && value.kind === 'texto' ? measure(text, value) : 0

  return (
    <section class="desk" aria-label="Vista previa">
      <PreviewGrid
        file={file}
        under={value.layer === 'debajo'}
        overlay={(page, size) => {
          if (!isReady || !pages.has(page)) return null
          const [width, height] = markSize(value, size[0], textWidth)
          return placeMarks(size, [width, height], value).map(([x, y], i) => {
            const place = { key: i, opacity: value.opacity, transform: `translate(${x} ${size[1] - y}) rotate(${-value.turn})` }
            if (value.kind === 'imagen') {
              return picture && <image {...place} href={picture} x={-width / 2} y={-height / 2} width={width} height={height} preserveAspectRatio="none" />
            }
            return (
              <text {...place} y={-baseline * value.size} text-anchor="middle" font-family={previewFonts[value.letter]} font-size={value.size} fill={value.color}>
                {/* Si no, la vista previa juntaría los espacios seguidos. */}
                {text.replaceAll(' ', '\u00a0')}
              </text>
            )
          })
        }}
      />
    </section>
  )
}

function measure(text: string, { letter, size }: WatermarkOptions): number {
  const context = document.createElement('canvas').getContext('2d')!
  context.font = `${size}px ${previewFonts[letter]}`
  context.fontKerning = 'none'
  return context.measureText(text).width
}

/** La dirección de una copia pequeña y derecha de la imagen, para que una foto grande no frene la vista previa. */
function usePicture(image: InputFile | null): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!image) return
    let made: string | undefined
    let left = false
    const canvas = document.createElement('canvas')
    const draw = async () => {
      await drawUpright(image, canvas, 800)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
      canvas.width = canvas.height = 0
      if (left || !blob) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    }
    // Ya se abrió al elegirla. Si ahora no hay memoria, se queda sin vista previa.
    draw().catch(() => {})
    return () => {
      left = true
      setUrl(undefined)
      if (made) URL.revokeObjectURL(made)
    }
  }, [image])
  return url
}
