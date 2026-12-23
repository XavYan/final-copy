/** Un color, escrito como «#17212b». */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  return (
    <label class="field">
      {label}
      <input type="color" value={value} onInput={(event) => onChange(event.currentTarget.value)} />
    </label>
  )
}
