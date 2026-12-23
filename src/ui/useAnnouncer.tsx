import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'

/** Dice cosas a los lectores de pantalla, también si se repite lo mismo. Hay que mostrar el primer valor. */
export function useAnnouncer(): [ComponentChildren, (text: string) => void] {
  const [said, setSaid] = useState({ text: '', times: 0 })
  const region = (
    <p class="hidden-text" role="status">
      {said.text && <span key={said.times}>{said.text}</span>}
    </p>
  )
  return [region, (text) => setSaid(({ times }) => ({ text, times: times + 1 }))]
}
