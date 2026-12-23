import { useRef, useState } from 'preact/hooks'
import type { InputFile, OptionsProps } from '../../core/types'
import { nameAmong } from '../../core/files'
import { describe } from '../../ui/FileList'
import { Icon, icons } from '../../ui/Icon'
import { TurnGrid } from '../../ui/PageGrid'
import { ResetButton } from '../../ui/ResetButton'
import { useAnnouncer } from '../../ui/useAnnouncer'
import type { TurnOptions } from './index'
import { rotarPdf } from './index'
import { applyTurn, matches, turned, type TurnFilter } from './turns'

const filters: [TurnFilter, string][] = [
  ['todas', 'Todas'],
  ['verticales', 'Solo las verticales'],
  ['horizontales', 'Solo las horizontales'],
]

export function Options({ files, value: { turns }, onChange, onFiles, onPick }: OptionsProps<TurnOptions>) {
  // Las páginas del filtro son las que tenían esa forma al elegirlo. Así, girar dos veces gira las mismas.
  const [{ filter, base }, setChoice] = useState<{ filter: TurnFilter; base: TurnOptions['turns'] }>({ filter: 'todas', base: turns })
  const [announcer, say] = useAnnouncer()
  const desk = useRef<HTMLElement>(null)
  const sizesOf = (file: InputFile) => file.pageSizes!.map((size, i) => turned(size, base[file.id]?.[i] ?? 0))
  const count = files.flatMap(sizesOf).filter((size) => matches(size, filter)).length
  const several = files.length > 1

  const turnAll = (delta: 90 | -90) => {
    onChange({
      turns: Object.fromEntries(files.map((file) => [file.id, applyTurn(turns[file.id]!, sizesOf(file), delta, filter)])),
    })
    const side = delta === 90 ? 'derecha' : 'izquierda'
    say(count === 1 ? `1 página girada a la ${side}` : `${count} páginas giradas a la ${side}`)
  }
  const turnOne = (file: InputFile, index: number, delta: 90 | -90) => {
    const next = turns[file.id]!.map((turn, i) => (i === index ? (turn + delta + 360) % 360 : turn))
    // La página girada entra en el filtro, o sale, según se ve ahora. Las demás siguen como estaban.
    const before = base[file.id] ?? next.map(() => 0)
    setChoice({ filter, base: { ...base, [file.id]: before.map((turn, i) => (i === index ? next[i]! : turn)) } })
    onChange({ turns: { ...turns, [file.id]: next } })
  }

  return (
    <>
      <section class="side" aria-label="Ajustes">
        <fieldset class="choices">
          <legend>Páginas que se giran</legend>
          {filters.map(([id, label]) => (
            <label key={id}>
              <input type="radio" name="filtro" checked={filter === id} onChange={() => setChoice({ filter: id, base: turns })} />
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
        {announcer}
        <button type="button" class="secondary" onClick={onPick}>
          Añadir otro PDF
        </button>
        <ResetButton onReset={() => {
            const initial = rotarPdf.defaults(files)
            setChoice({ filter, base: initial.turns })
            onChange(initial)
          }} />
      </section>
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
                    say(`${nameAmong(files, file)} quitado`)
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
    </>
  )
}
