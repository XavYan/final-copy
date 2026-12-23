import type { ComponentType } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { AppError, messageFor, toAppError } from '../core/errors'
import { formatSize, zipFiles } from '../core/files'
import { type Incoming, openIncoming } from '../core/intake'
import { type RunningTool, runTool } from '../core/runner'
import { session } from '../core/session'
import type { InputFile, OptionsProps, OutputFile, ToolDef, ToolResult } from '../core/types'
import { FileDrop } from './FileDrop'
import { Icon, icons } from './Icon'
import { PasswordDialog } from './PasswordDialog'
import { Progress, spokenProgress } from './Progress'
import { ResultPanel } from './ResultPanel'
import { SafeButton } from './SafeButton'

/** Desde aquí se avisa de que puede ir lento. Las pruebas lo rebajan. */
const largeTotal = () => (globalThis as { largeTotalForTests?: number }).largeTotalForTests ?? 100_000_000

type Phase =
  | { name: 'ajustes' }
  | { name: 'proceso'; done: number; total: number }
  | { name: 'resultado'; result: ToolResult; download: OutputFile; url: string }

interface PasswordRequest {
  fileName: string
  wrong: boolean
  answer(password: string | null): void
}

export function ToolScreen({ tool }: { tool: ToolDef<any> }) {
  const [files, setFiles] = useState<InputFile[]>([])
  const [options, setOptions] = useState<unknown>(() => tool.defaults([]))
  const [phase, setPhase] = useState<Phase>({ name: 'ajustes' })
  const [opening, setOpening] = useState('')
  const [messages, setMessages] = useState<string[]>([])
  const [request, setRequest] = useState<PasswordRequest | null>(null)
  const [Options, setOptionsView] = useState<ComponentType<OptionsProps<any>> | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const running = useRef<RunningTool | null>(null)
  const url = useRef<string | null>(null)
  // Los archivos se abren de uno en uno, y mientras tanto la lista puede cambiar.
  const current = useRef<InputFile[]>([])
  const leaving = useRef(new AbortController())
  const focusAction = useRef(false)

  const changeFiles = useCallback((next: InputFile[]) => {
    current.current = next
    setFiles(next)
    setOptions((before: unknown) => tool.adapt?.(before, next) ?? tool.defaults(next))
  }, [tool])

  const release = () => {
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = null
  }

  const add = useCallback(async (incoming: Incoming[]) => {
    const { signal } = leaving.current
    const single = tool.maxFiles === 1
    const room = single ? 1 : tool.maxFiles - current.current.length
    const problems: string[] = []
    setMessages([])
    for (const [i, item] of incoming.slice(0, room).entries()) {
      setOpening(incoming.length === 1 ? `Abriendo ${item.name}` : `Abriendo ${i + 1} de ${Math.min(incoming.length, room)}`)
      try {
        const ask = (fileName: string, wrong: boolean) =>
          new Promise<string | null>((resolve) => {
            // Se cierra mientras se prueba, y si no era la buena se abre otra vez vacío.
            const answer = (password: string | null) => {
              setRequest(null)
              resolve(password)
            }
            setRequest({ fileName, wrong, answer })
          })
        const file = await openIncoming(item, tool.accept, ask, signal)
        if (signal.aborted) return
        if (file) changeFiles(single ? [file] : [...current.current, file])
      } catch (error) {
        if (signal.aborted) return
        problems.push(`${item.name}: ${toAppError(error).message}`)
      }
    }
    if (incoming.length > room) {
      problems.push(
        single
          ? 'Esta herramienta trabaja con un solo archivo. Se ha abierto el primero.'
          : `Caben ${tool.maxFiles} archivos como máximo. No se han añadido los últimos ${incoming.length - room}.`,
      )
    }
    setOpening('')
    setMessages(problems)
    // El botón o el diálogo que tenía el foco ya no está.
    if (document.activeElement === document.body) title.current!.focus()
  }, [tool, changeFiles])

  useEffect(() => {
    title.current!.focus()
    // Se retiran al terminar de abrirlos: si se sale antes, siguen esperando en la portada.
    const brought = session.waiting().filter((file) => tool.accept.includes(file.mime))
    if (brought.length > 0) {
      void add(brought.map((file) => ({ name: file.name, read: async () => file.bytes }))).then(() => {
        if (!leaving.current.signal.aborted) session.take(tool.accept)
      })
    }
    tool.loadOptions().then(
      (view) => setOptionsView(() => view),
      () => setMessages([messageFor('inesperado')]),
    )
    return () => {
      leaving.current.abort()
      running.current?.cancel()
      release()
    }
  }, [])

  const run = async () => {
    const { signal } = leaving.current
    setMessages([])
    setPhase({ name: 'proceso', done: 0, total: 0 })
    try {
      running.current = runTool(tool, files, options, {
        progress: (done, total) => setPhase({ name: 'proceso', done, total }),
      })
      const result = await running.current.result
      if (result.files.length === 0 && result.warnings.length > 0) {
        if (signal.aborted) return
        // No es un fallo: sencillamente no había nada que entregar.
        setPhase({ name: 'ajustes' })
        setMessages(result.warnings)
        focusAction.current = true
        return
      }
      const download = await toDownload(result)
      if (signal.aborted) return
      url.current = URL.createObjectURL(new Blob([download.bytes as BlobPart], { type: download.mime }))
      setPhase({ name: 'resultado', result, download, url: url.current })
    } catch (cause) {
      if (signal.aborted) return
      const error = toAppError(cause)
      if (error.code === 'inesperado') console.error(cause)
      setPhase({ name: 'ajustes' })
      setMessages([error.message])
      focusAction.current = true
    } finally {
      running.current = null
    }
  }

  useEffect(() => {
    // Si acaba enseguida, este efecto puede llegar tarde y ser aún el del proceso.
    if (!focusAction.current || phase.name !== 'ajustes') return
    action.current?.focus()
    focusAction.current = false
  }, [phase])

  const loaded = files.length > 0
  const busy = opening !== '' || phase.name === 'proceso'
  const problem = tool.validate(options, files)
  const total = files.reduce((sum, file) => sum + file.bytes.length, 0)

  return (
    <div class="tool">
      <header class="tool-bar">
        <a class="icon-button" href="#/" aria-label="Volver a las herramientas">
          <Icon path={icons.back} />
        </a>
        <h1 ref={title} tabIndex={-1}>
          {tool.name}
        </h1>
        <span class="logo" aria-hidden="true">FC</span>
      </header>
      <main class={`tool-body ${loaded && phase.name !== 'resultado' ? 'with-files' : ''}`}>
        <div class="messages" role="alert">
          {messages.map((message, i) => (
            <p key={i}>{message}</p>
          ))}
        </div>
        <p class="opening" role="status">
          {opening}
        </p>
        <p class="hidden-text" role="status">
          {phase.name === 'proceso' && spokenProgress(phase.done, phase.total)}
        </p>
        <FileDrop
          accept={tool.accept}
          multiple={tool.maxFiles > 1}
          loaded={loaded}
          disabled={busy || phase.name === 'resultado'}
          inputRef={input}
          onFiles={add}
        />
        {phase.name === 'resultado' ? (
          <ResultPanel
            result={phase.result}
            download={phase.download}
            url={phase.url}
            onContinue={() => {
              session.carry(phase.result.files)
              location.hash = '#/'
            }}
            onRestart={() => {
              release()
              changeFiles([])
              setPhase({ name: 'ajustes' })
              title.current!.focus()
            }}
          />
        ) : (
          <>
            {loaded && Options && (
              // Durante el proceso se ve lo elegido, pero no se puede cambiar.
              <div class="workspace" inert={busy}>
                <Options
                  files={files}
                  value={options}
                  onChange={setOptions}
                  onFiles={(next) => {
                    changeFiles(next)
                    // Sin archivos desaparece todo esto, también el botón que tenía el foco.
                    if (next.length === 0) title.current!.focus()
                  }}
                  onPick={() => input.current?.click()}
                />
              </div>
            )}
            {loaded && (
              <div class="action">
                {total >= largeTotal() && (
                  <p class="notice">
                    Son {formatSize(total)} en total. Puede ir lento o fallar, sobre todo en el móvil.
                  </p>
                )}
                {phase.name === 'proceso' ? (
                  <Progress
                    done={phase.done}
                    total={phase.total}
                    onCancel={() => running.current?.cancel()}
                  />
                ) : (
                  <>
                    <SafeButton
                      class="primary"
                      buttonRef={action}
                      disabled={busy || problem !== null}
                      aria-describedby={problem ? 'motivo' : undefined}
                      onClick={run}
                    >
                      {tool.actionLabel}
                    </SafeButton>
                    {problem && (
                      <p id="motivo" class="reason">
                        {problem}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>
      {request && (
        <PasswordDialog
          fileName={request.fileName}
          wrong={request.wrong}
          onAnswer={request.answer}
        />
      )}
    </div>
  )
}

async function toDownload({ files, zipName }: ToolResult): Promise<OutputFile> {
  if (files.length === 0) throw new AppError('inesperado')
  if (files.length === 1) return files[0]!
  return { name: zipName ?? 'final-copy.zip', mime: 'application/zip', bytes: await zipFiles(files) }
}
