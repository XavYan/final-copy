import { useState } from 'preact/hooks'
import type { OptionsProps } from '../../core/types'
import { CropArea } from '../../ui/CropArea'
import { CurrentFile } from '../../ui/CurrentFile'
import { Icon, icons } from '../../ui/Icon'
import { ResetButton } from '../../ui/ResetButton'
import { TextField } from '../../ui/TextField'
import { type Cut, isValidCut, noCut, type Side, smallest } from './area'
import type { CropOptions } from './index'
import { recortarPdf } from './index'

const sides: [Side, string][] = [
  ['top', 'Arriba'],
  ['bottom', 'Abajo'],
  ['left', 'Izquierda'],
  ['right', 'Derecha'],
]

const mmPerPoint = 25.4 / 72
const inMm = (value: number) => value.toLocaleString('es', { maximumFractionDigits: 1, useGrouping: false })

export function Options({ files, value, onChange, onPick }: OptionsProps<CropOptions>) {
  const file = files[0]!
  const { scope, page, cut } = value
  const count = file.pageCount!
  const [width, height] = file.pageSizes![page - 1]!.map((side) => side * mmPerPoint) as [number, number]
  const isValid = isValidCut(cut)
  const change = (next: Partial<CropOptions>) => onChange({ ...value, ...next })
  const kept = (cut: Cut) => `${inMm((1 - cut.left - cut.right) * width)} × ${inMm((1 - cut.top - cut.bottom) * height)} mm`
  const isMixed = file.pageSizes!.some(([w, h]) => Math.abs(w * mmPerPoint - width) > 0.5 || Math.abs(h * mmPerPoint - height) > 0.5)

  return (
    <>
      <section class="desk" aria-label="Página">
        {count > 1 && <Pager page={page} count={count} onChange={(page) => change({ page })} />}
        <CropArea
          file={file}
          page={page}
          cut={isValid ? cut : noCut}
          onChange={(cut) => change({ cut })}
        />
      </section>
      <section class="side" aria-label="Ajustes">
        <CurrentFile file={file} onPick={onPick} />
        {count > 1 && (
          <fieldset class="choices">
            <legend>Páginas que se recortan</legend>
            <label>
              <input type="radio" name="alcance" checked={scope === 'todas'} onChange={() => change({ scope: 'todas' })} />
              Todas
            </label>
            <label>
              <input type="radio" name="alcance" checked={scope === 'una'} onChange={() => change({ scope: 'una' })} />
              Solo la que se ve, la {page}
            </label>
          </fieldset>
        )}
        {scope === 'todas' && isMixed && <p>Hay páginas de distinto tamaño. En todas se quita la misma proporción.</p>}
        <fieldset class="margins">
          <legend>Lo que se quita, en milímetros</legend>
          {sides.map(([side, label]) => (
            <MarginField
              key={side}
              label={label}
              value={cut[side] * (side === 'top' || side === 'bottom' ? height : width)}
              onChange={(mm) => change({ cut: { ...cut, [side]: mm / (side === 'top' || side === 'bottom' ? height : width) } })}
            />
          ))}
        </fieldset>
        <p role="status">{isValid ? `Quedan ${kept(cut)}.` : problemOf(cut)}</p>
        <p>Recortar oculta lo de fuera, no lo borra. No sirve para tapar datos privados.</p>
        <ResetButton said="Recorte restablecido" onReset={() => onChange({ ...recortarPdf.defaults(files), page })} />
      </section>
    </>
  )
}

const problemOf = (cut: Cut) =>
  Object.values(cut).some(Number.isNaN)
    ? 'Escribe los márgenes con números.'
    : `Quitas demasiado. Tiene que quedar al menos el ${smallest * 100} % del ancho y del alto.`

/** Milímetros, con un decimal o los que se escriban. NaN mientras lo escrito no vale. */
function MarginField({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  const [typed, setTyped] = useState('')
  const read = (text: string) => (/^\s*(\d+[.,]?\d*|[.,]\d+)\s*$/.test(text) ? Number(text.replace(',', '.')) : Number.NaN)
  const isTyped = Number.isNaN(value) || Math.abs(read(typed) - value) < 1e-6
  return (
    <TextField
      label={label}
      inputMode="decimal"
      value={isTyped ? typed : inMm(value)}
      error={Number.isNaN(value) ? 'Escribe un número, como 12,5.' : undefined}
      onInput={(text) => {
        setTyped(text)
        onChange(read(text))
      }}
    />
  )
}

function Pager({ page, count, onChange }: { page: number; count: number; onChange(page: number): void }) {
  const [typed, setTyped] = useState<string | null>(null)
  // Al llegar al final no se desactivan, para no perder el foco.
  const go = (next: number) => {
    setTyped(null)
    if (next >= 1 && next <= count) onChange(next)
  }
  return (
    <div class="pager">
      <button type="button" class="icon-button" aria-label="Página anterior" aria-disabled={page === 1} onClick={() => go(page - 1)}>
        <Icon path={icons.back} size={20} />
      </button>
      <label>
        Página{' '}
        <input
          type="text"
          inputMode="numeric"
          autocomplete="off"
          value={typed ?? page}
          onInput={({ currentTarget: { value } }) => {
            setTyped(value)
            if (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= count) onChange(Number(value))
          }}
          onBlur={() => setTyped(null)}
        />{' '}
        de {count}
      </label>
      <button type="button" class="icon-button" aria-label="Página siguiente" aria-disabled={page === count} onClick={() => go(page + 1)}>
        <Icon path={icons.forward} size={20} />
      </button>
    </div>
  )
}
