import { letterProblem, previewFonts } from '../../core/letters'
import type { OptionsProps } from '../../core/types'
import { ColorField } from '../../ui/ColorField'
import { CurrentFile } from '../../ui/CurrentFile'
import { LetterField } from '../../ui/LetterField'
import { NumberField } from '../../ui/NumberField'
import { PreviewGrid } from '../../ui/PageGrid'
import { PagesField } from '../../ui/PagesField'
import { PositionPicker } from '../../ui/PositionPicker'
import { Segments } from '../../ui/Segments'
import { TextField } from '../../ui/TextField'
import { limits, numerosDePagina } from './index'
import { type NumberOptions, numbersFor } from './layout'

const positions: [NumberOptions['position'], string][] = [
  ['arriba-izquierda', 'Arriba a la izquierda'],
  ['arriba-centro', 'Arriba en el centro'],
  ['arriba-derecha', 'Arriba a la derecha'],
  ['abajo-izquierda', 'Abajo a la izquierda'],
  ['abajo-centro', 'Abajo en el centro'],
  ['abajo-derecha', 'Abajo a la derecha'],
]

const shortcuts = [
  ['Solo número', '{n}'],
  ['Página {n}', 'Página {n}'],
  ['Página {n} de {p}', 'Página {n} de {p}'],
] as const

export function Options({ files, value, onChange, onPick }: OptionsProps<NumberOptions>) {
  const file = files[0]!
  const change = (next: Partial<NumberOptions>) => onChange({ ...value, ...next })
  // Con algo mal escrito no se sabe qué saldría.
  const isReady = numerosDePagina.validate(value, files) === null
  const numbers = new Map(isReady ? numbersFor(value, file.pageSizes!).map((number) => [number.page, number]) : [])

  return (
    <>
      <section class="side" aria-label="Ajustes">
        <CurrentFile file={file} onPick={onPick} />
        <PositionPicker legend="Posición" options={positions} value={value.position} onChange={(position) => change({ position })} />
        <Segments
          legend="Margen"
          options={[[14, 'Pequeño'], [28, 'Normal'], [42, 'Grande']]}
          value={value.margin}
          onChange={(margin) => change({ margin })}
        />
        <TextField
          label="Texto"
          value={value.text}
          maxLength={limits.text}
          error={letterProblem(value.text)}
          onInput={(text) => change({ text })}
        />
        <div class="shortcuts" role="group" aria-label="Textos preparados">
          {shortcuts.map(([label, text]) => (
            <button key={text} type="button" class="secondary" onClick={() => change({ text })}>
              {label}
            </button>
          ))}
        </div>
        <p>{'{n} es el número de la página, y {p}, el último.'}</p>
        <PagesField
          key={file.id}
          label="Páginas que se numeran"
          pageCount={file.pageCount!}
          pages={value.pages}
          error={value.pagesError}
          onChange={(pages, pagesError) => change({ pages, pagesError })}
        />
        <NumberField label="Primer número" value={value.first} limits={limits.first} onChange={(first) => change({ first })} />
        <div>
          <label class="check">
            <input type="checkbox" checked={value.cover} onChange={(event) => change({ cover: event.currentTarget.checked })} />
            La primera página es la portada
          </label>
          <label class="check">
            <input type="checkbox" checked={value.facing} onChange={(event) => change({ facing: event.currentTarget.checked })} />
            Doble cara: cambia de lado en las pares
          </label>
        </div>
        <LetterField value={value.letter} onChange={(letter) => change({ letter })} />
        <NumberField label="Tamaño de la letra" value={value.size} limits={limits.size} onChange={(size) => change({ size })} />
        <ColorField label="Color" value={value.color} onChange={(color) => change({ color })} />
      </section>
      <section class="desk" aria-label="Vista previa">
        <PreviewGrid
          file={file}
          overlay={(page, [, height]) => {
            const number = numbers.get(page)
            return (
              number && (
                <text
                  x={number.x}
                  y={height - number.y}
                  text-anchor={number.anchor}
                  font-family={previewFonts[value.letter]}
                  font-size={value.size}
                  fill={value.color}
                >
                  {/* Si no, la vista previa juntaría los espacios seguidos. */}
                  {number.text.replaceAll(' ', '\u00a0')}
                </text>
              )
            )
          }}
        />
      </section>
    </>
  )
}
