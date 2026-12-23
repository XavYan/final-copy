import { useState } from 'preact/hooks'

/** Deshace todos los cambios. No se desactiva al pulsarlo, para no perder el foco. */
export function ResetButton({ onReset }: { onReset(): void }) {
  const [times, setTimes] = useState(0)
  return (
    <>
      <button
        type="button"
        class="secondary"
        onClick={() => {
          onReset()
          setTimes(times + 1)
        }}
      >
        Restablecer
      </button>
      <span class="hidden-text" role="status">
        {times > 0 && <span key={times}>Páginas restablecidas</span>}
      </span>
    </>
  )
}
