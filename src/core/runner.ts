import { AppError, type ErrorCode, toAppError } from './errors'
import type { InputFile, ToolDef, ToolResult } from './types'

export interface WorkerRequest {
  toolId: string
  files: InputFile[]
  options: unknown
}

export type WorkerReply =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; result: ToolResult }
  | { type: 'error'; code: ErrorCode }

export interface RunEvents {
  progress(done: number, total: number): void
}

export interface RunningTool {
  /** Si falla, siempre es con un AppError. */
  result: Promise<ToolResult>
  cancel(): void
}

/** Ejecuta una herramienta sin tocar los archivos originales. */
export function runTool<O>(tool: ToolDef<O>, files: InputFile[], options: O, on: RunEvents): RunningTool {
  const controller = new AbortController()
  const { signal } = controller
  const cancelled = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(new AppError('cancelado')))
  })
  const progress = (done: number, total: number) => {
    if (!signal.aborted) on.progress(done, total)
  }
  const start = tool.runsIn === 'worker' ? runInWorker : runInPage
  const work = start(tool, files, options, { signal, progress })
  return {
    result: Promise.race([work, cancelled]).catch((error) => {
      throw toAppError(error)
    }),
    cancel: () => controller.abort(),
  }
}

type Context = RunEvents & { signal: AbortSignal }

async function runInPage<O>(tool: ToolDef<O>, files: InputFile[], options: O, ctx: Context): Promise<ToolResult> {
  const run = await tool.loadRun()
  ctx.signal.throwIfAborted()
  return run(files.map((file) => ({ ...file, bytes: file.bytes.slice() })), options, ctx)
}

async function runInWorker<O>(tool: ToolDef<O>, files: InputFile[], options: O, ctx: Context): Promise<ToolResult> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  return new Promise<ToolResult>((resolve, reject) => {
    ctx.signal.addEventListener('abort', () => reject(new AppError('cancelado')))
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'progress') ctx.progress(data.done, data.total)
      else if (data.type === 'done') resolve(data.result)
      else reject(new AppError(data.code))
    }
    worker.onerror = (event) => reject(new AppError('inesperado', { cause: event }))
    worker.onmessageerror = () => reject(new AppError('inesperado'))
    // Sin lista de transferencia, el navegador envía una copia de los bytes.
    worker.postMessage({ toolId: tool.id, files, options } satisfies WorkerRequest)
  }).finally(() => worker.terminate())
}
