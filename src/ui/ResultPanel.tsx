import { useEffect, useRef } from 'preact/hooks'
import { formatSize } from '../core/files'
import type { OutputFile, ToolResult } from '../core/types'

interface Props {
  result: ToolResult
  /** El archivo que se descarga: el único resultado, o un ZIP con todos. */
  download: OutputFile
  url: string
  onRestart(): void
  onContinue(): void
}

export function ResultPanel({ result, download, url, onRestart, onContinue }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    link.current!.click()
    heading.current!.focus()
  }, [])
  const count = result.files.length

  return (
    <div class="result">
      <h2 ref={heading} tabIndex={-1}>
        {count === 1 ? 'Tu archivo está listo' : `Tus ${count} archivos están listos`}
      </h2>
      <p class="file-name">
        <strong>{download.name}</strong>
        <span>{formatSize(download.bytes.length)}</span>
      </p>
      {result.notes && (
        <ul class="notes">
          {result.notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
      )}
      {result.warnings.length > 0 && (
        <ul class="warnings">
          {result.warnings.map((warning, i) => (
            <li key={i}>{warning}</li>
          ))}
        </ul>
      )}
      <div class="buttons">
        <a class="primary" ref={link} href={url} download={download.name}>
          Descargar otra vez
        </a>
        <button type="button" class="secondary" onClick={onContinue}>
          Seguir con otra herramienta
        </button>
        <button type="button" class="secondary" onClick={onRestart}>
          Empezar de nuevo
        </button>
      </div>
    </div>
  )
}
