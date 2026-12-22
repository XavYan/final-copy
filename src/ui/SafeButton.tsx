import type { ButtonHTMLAttributes, Ref } from 'preact'
import { useEffect, useState } from 'preact/hooks'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'ref'> & { buttonRef?: Ref<HTMLButtonElement> }

/**
 * Botón que aparece justo donde había otro. Durante medio segundo no hace caso,
 * para que un doble clic en el anterior no lo pulse también.
 */
export function SafeButton({ onClick, disabled, buttonRef, ...rest }: Props) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 500)
    return () => clearTimeout(timer)
  }, [])
  return (
    <button
      type="button"
      {...rest}
      ref={buttonRef}
      disabled={disabled}
      aria-disabled={!ready || undefined}
      onClick={ready ? onClick : undefined}
    />
  )
}
