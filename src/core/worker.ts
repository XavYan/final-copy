import { registry } from '../tools/registry'
import { toAppError } from './errors'
import type { WorkerReply, WorkerRequest } from './runner'

const reply = (message: WorkerReply, transfer: Transferable[] = []) => self.postMessage(message, { transfer })

function fail(error: unknown): void {
  const { code } = toAppError(error)
  if (code === 'inesperado') console.error(error)
  reply({ type: 'error', code })
}

// Un fallo suelto dentro de una herramienta no debe dejar la pantalla esperando.
self.onunhandledrejection = (event) => fail(event.reason)

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    const tool = registry.find((t) => t.id === data.toolId)
    if (!tool) throw new Error(`No existe la herramienta ${data.toolId}`)
    const run = await tool.loadRun()
    const result = await run(data.files, data.options, {
      // Cancelar termina el proceso entero, así que esta señal nunca salta.
      signal: new AbortController().signal,
      progress: (done, total) => reply({ type: 'progress', done, total }),
    })
    const buffers = new Set(result.files.map((file) => file.bytes.buffer as ArrayBuffer))
    reply({ type: 'done', result }, [...buffers])
  } catch (error) {
    fail(error)
  }
}
