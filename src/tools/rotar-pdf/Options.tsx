import { useRef, useState } from 'preact/hooks'
import type { InputFile, OptionsProps } from '../../core/types'
import { describe, nameAmong } from '../../ui/FileList'
import { Icon, icons } from '../../ui/Icon'
import { TurnGrid } from '../../ui/PageGrid'
import { ResetButton } from '../../ui/ResetButton'
import type { TurnOptions } from './index'
import { rotarPdf } from './index'
import { applyTurn, matches, type TurnFilter } from './turns'

const filters: [TurnFilter, string][] = [
  ['todas', 'Todas'],
  ['verticales', 'Solo las verticales'],
  ['horizontales', 'Solo las horizontales'],
]

export function Options({ files, value: { turns }, onChange, onFiles, onPick }: OptionsProps<TurnOptions>) {
  const [filter, setFilter] = useState<TurnFilter>('todas')
  const [said, setSaid] = useState({ text: '', times: 0 })
  const desk = useRef<HTMLElement>(null)
  const count = files.flatMap((file) => file.pageSizes!).filter((size) => matches(size, filter)).length
  const several = files.length > 1

  const turnAll = (delta: 90 | -90) => {
    onChange({
      turns: Object.fromEntries(files.map(({ id, pageSizes }) => [id, applyTurn(turns[id]!, pageSizes!, delta, filter)])),
    })
    const side = delta === 90 ? 'derecha' : 'izquierda'
    const text = count === 1 ? `1 página girada a la ${side}` : `${count} páginas giradas a la ${side}`
    setSaid({ text, times: said.times + 1 })
  }
  const turnOne = (file: InputFile, index: number, delta: 90 | -90) => {
    const next = turns[file.id]!.map((turn, i) => (i === index ? (turn + delta + 360) % 360 : turn))
    onChange({ turns: { ...turns, [file.id]: next } })
  }

  return (
    <>
      <section class="desk" ref={desk} tabIndex={-1} aria-label="Páginas">
        {files.map((file) => (
          <div class="turn-file" key={file.id}>
            <header>
              <p class="file-name">
                <strong>{file.name}</strong>
                <span>{describe(file)}</span>
              </p>
              {several && (
                <button
                  type="button"
                  class="icon-button"
                  aria-label={`Quitar ${nameAmong(files, file)}`}
                  onClick={() => {
                    desk.current!.focus()
                    onFiles(files.filter((other) => other !== file))
                  }}
                >
                  <Icon path={icons.remove} size={20} />
                </button>
              )}
            </header>
            <TurnGrid
              fileName={several ? nameAmong(files, file) : undefined}
              items={turns[file.id]!.map((rotate, i) => ({ key: String(i), file, page: i + 1, rotate }))}
              onTurn={(index, delta) => turnOne(file, index, delta)}
            />
          </div>
        ))}
      </section>
      <section class="side" aria-label="Ajustes">
        <fieldset class="choices">
          <legend>Páginas que se giran</legend>
          {filters.map(([id, label]) => (
            <label key={id}>
              <input type="radio" name="filtro" checked={filter === id} onChange={() => setFilter(id)} />
              {label}
            </label>
          ))}
        </fieldset>
        {count === 0 && <p>No hay páginas {filter}.</p>}
        <div class="pair">
          <button type="button" class="secondary" aria-label="Girar a la izquierda" disabled={count === 0} onClick={() => turnAll(-90)}>
            <Icon path={icons.turnLeft} size={20} />
            Izquierda
          </button>
          <button type="button" class="secondary" aria-label="Girar a la derecha" disabled={count === 0} onClick={() => turnAll(90)}>
            <Icon path={icons.turnRight} size={20} />
            Derecha
          </button>
        </div>
        <p class="hidden-text" role="status">
          {said.text && <span key={said.times}>{said.text}</span>}
        </p>
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
        <ResetButton onReset={() => onChange(rotarPdf.defaults(files))} />
      </section>
    </>
  )
}
