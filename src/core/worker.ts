import { registry } from '../tools/registry'
import { toAppError } from './errors'
import type { WorkerReply, WorkerRequest } from './runner'
import type { ToolResult } from './types'

const reply = (message: WorkerReply, transfer: Transferable[] = []) => self.postMessage(message, { transfer })

function fail(error: unknown): void {
  const { code, fileName } = toAppError(error)
  if (code === 'inesperado') console.error(error)
  reply({ type: 'error', code, fileName })
}

// Un fallo suelto dentro de una herramienta no debe dejar la pantalla esperando.
self.onunhandledrejection = (event) => fail(event.reason)

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'inspect') {
      const { inspectPdf } = await import('./pdf')
      reply({ type: 'done', result: await inspectPdf(data.file) })
      return
    }
    const result = await run(data)
    const buffers = new Set(result.files.map((file) => file.bytes.buffer as ArrayBuffer))
    reply({ type: 'done', result }, [...buffers])
  } catch (error) {
    fail(error)
  }
}

async function run({ toolId, files, options }: Extract<WorkerRequest, { type: 'run' }>): Promise<ToolResult> {
  const tool = registry.find((t) => t.id === toolId)
  if (!tool) throw new Error(`No existe la herramienta ${toolId}`)
  const start = await tool.loadRun()
  return start(files, options, {
    // Cancelar termina el proceso entero, así que esta señal nunca salta.
    signal: new AbortController().signal,
    progress: (done, total) => reply({ type: 'progress', done, total }),
  })
}
