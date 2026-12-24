import { useAnnouncer } from './useAnnouncer'

/** Deshace todos los cambios. No se desactiva al pulsarlo, para no perder el foco. */
export function ResetButton({ onReset, said = 'Páginas restablecidas' }: { onReset(): void; said?: string }) {
  const [announcer, say] = useAnnouncer()
  const reset = () => {
    onReset()
    say(said)
  }
  return (
    <>
      <button type="button" class="secondary" onClick={reset}>
        Restablecer
      </button>
      {announcer}
    </>
  )
}
