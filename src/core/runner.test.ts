import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { file, makePdf } from '../../tests/fixtures/make'
import { AppError } from './errors'
import { inspectInWorker, runTool, type WorkerRequest } from './runner'
import type { Run, ToolDef } from './types'

const { registry } = vi.hoisted(() => ({ registry: [] as ToolDef<any>[] }))
vi.mock('../tools/registry', () => ({ registry }))

type Handler = ((event: { data: unknown }) => void) | null

/** El `self` que ve worker.ts. Sus respuestas van al último trabajo creado. */
const scope = {
  onmessage: null as Handler,
  onunhandledrejection: null as ((event: { reason: unknown }) => void) | null,
  postMessage(reply: unknown, options: StructuredSerializeOptions) {
    const worker = workers.at(-1)!
    const data = structuredClone(reply, options)
    if (!worker.terminated) worker.onmessage?.({ data })
  },
}
vi.stubGlobal('self', scope)
await import('./worker')

const workers: FakeWorker[] = []

/** Hace de Worker con el código real de worker.ts. Copia los mensajes, como el navegador. */
class FakeWorker {
  onmessage: Handler = null
  onerror: ((event: Event) => void) | null = null
  terminated = false

  constructor() {
    workers.push(this)
  }

  postMessage(request: WorkerRequest) {
    scope.onmessage!({ data: structuredClone(request) })
  }

  terminate() {
    this.terminated = true
  }
}
vi.stubGlobal('Worker', FakeWorker)

beforeEach(() => {
  registry.length = 0
  workers.length = 0
})
afterEach(() => vi.restoreAllMocks())

function tool(runsIn: 'worker' | 'page', run: Run<unknown>): ToolDef<unknown> {
  const def: ToolDef<unknown> = {
    id: 'prueba', name: 'Prueba', group: 'Ordenar', icon: '', keywords: [],
    accept: [], minFiles: 1, maxFiles: 1, runsIn, actionLabel: 'Probar',
    defaults: () => ({}),
    validate: () => null,
    loadRun: async () => run,
    loadOptions: async () => () => null,
  }
  registry.push(def)
  return def
}

const ok: Run<unknown> = async ([input], _options, ctx) => {
  for (let i = 1; i <= 3; i++) ctx.progress(i, 3)
  return { files: [{ name: 'sale.pdf', mime: '', bytes: input!.bytes }], warnings: [] }
}
const echo: Run<unknown> = async (_files, options) => ({ files: [], warnings: [JSON.stringify(options)] })
const never: Run<unknown> = () => new Promise(() => {})
const fails = (error: unknown): Run<unknown> => async () => {
  throw error
}
const input = () => file(Uint8Array.of(1, 2, 3))

for (const mode of ['page', 'worker'] as const) {
  test(`${mode}: devuelve el resultado, avisa del avance y no toca el original`, async () => {
    const progress = vi.fn()
    const f = input()
    const { files } = await runTool(tool(mode, ok), [f], {}, { progress }).result
    expect(files).toEqual([{ name: 'sale.pdf', mime: '', bytes: Uint8Array.of(1, 2, 3) }])
    expect(progress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]])
    files[0]!.bytes.fill(9)
    expect(f.bytes).toEqual(Uint8Array.of(1, 2, 3))
    if (mode === 'worker') expect(workers[0]!.terminated).toBe(true)
  })

  test(`${mode}: la herramienta recibe las opciones`, async () => {
    const { result } = runTool(tool(mode, echo), [input()], { order: ['b', 'a'] }, { progress() {} })
    expect((await result).warnings).toEqual(['{"order":["b","a"]}'])
  })

  test(`${mode}: cancelar corta el trabajo aunque la herramienta no responda`, async () => {
    const running = runTool(tool(mode, never), [input()], {}, { progress() {} })
    running.cancel()
    await expect(running.result).rejects.toMatchObject({ code: 'cancelado' })
    if (mode === 'worker') expect(workers[0]!.terminated).toBe(true)
  })

  test(`${mode}: explica cada fallo`, async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const codeOf = (error: unknown) =>
      runTool(tool(mode, fails(error)), [input()], {}, { progress() {} }).result.catch((e) => {
        registry.length = 0
        return e.code
      })
    expect(await codeOf(new Error('bum'))).toBe('inesperado')
    expect(await codeOf('ni siquiera es un Error')).toBe('inesperado')
    expect(await codeOf(new TypeError('Failed to fetch dynamically imported module: https://a/b.js'))).toBe('recarga')
    expect(await codeOf(new TypeError('error loading dynamically imported module: https://a/b.js'))).toBe('recarga')
    expect(await codeOf(new TypeError('Importing a module script failed.'))).toBe('recarga')
    expect(await codeOf(new RangeError('Invalid typed array length: 99'))).toBe('memoria')
    expect(await codeOf(new RangeError('Maximum call stack size exceeded'))).toBe('inesperado')
    expect(await codeOf(new RangeError('Offset is outside the bounds of the DataView'))).toBe('inesperado')
    expect(await codeOf(new AppError('danado'))).toBe('danado')
  })
}

test('page: al cancelar, la herramienta recibe el aviso y ya no se cuenta su avance', async () => {
  const progress = vi.fn()
  let context: Parameters<Run<unknown>>[2]
  const running = runTool(tool('page', (_f, _o, ctx) => ((context = ctx), new Promise(() => {}))), [input()], {}, { progress })
  await vi.waitFor(() => expect(context).toBeDefined())
  running.cancel()
  await expect(running.result).rejects.toMatchObject({ code: 'cancelado' })
  expect(context!.signal.aborted).toBe(true)
  context!.progress(1, 2)
  expect(progress).not.toHaveBeenCalled()
})

test('worker: si el proceso no arranca, avisa en lugar de quedarse esperando', async () => {
  const running = runTool(tool('worker', never), [input()], {}, { progress() {} })
  workers[0]!.onerror!(new Event('error'))
  await expect(running.result).rejects.toMatchObject({ code: 'recarga' })
  expect(workers[0]!.terminated).toBe(true)
})

test('worker: si ni siquiera se puede crear el proceso, también avisa', async () => {
  vi.stubGlobal('Worker', class { constructor() { throw new Error('bloqueado') } })
  const running = runTool(tool('worker', ok), [input()], {}, { progress() {} })
  vi.stubGlobal('Worker', FakeWorker)
  await expect(running.result).rejects.toMatchObject({ code: 'inesperado' })
})

test('worker: un fallo suelto dentro de la herramienta también llega', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const running = runTool(tool('worker', never), [input()], {}, { progress() {} })
  scope.onunhandledrejection!({ reason: new Error('suelto') })
  await expect(running.result).rejects.toMatchObject({ code: 'inesperado' })
})

test('page: si se cancela antes de cargarla, la herramienta no llega a empezar', async () => {
  const run = vi.fn(never)
  const running = runTool(tool('page', run), [input()], {}, { progress() {} })
  running.cancel()
  await expect(running.result).rejects.toMatchObject({ code: 'cancelado' })
  await new Promise((resolve) => setTimeout(resolve))
  expect(run).not.toHaveBeenCalled()
})

test('cancelar cuando ya ha terminado no cambia nada', async () => {
  const running = runTool(tool('page', ok), [input()], {}, { progress() {} })
  await running.result
  running.cancel()
  expect((await running.result).files).toHaveLength(1)
})

test('cuenta las páginas en segundo plano', async () => {
  const { signal } = new AbortController()
  const pdf = file(await makePdf({ pages: 2 }))
  expect(await inspectInWorker(pdf, signal)).toMatchObject({ pageCount: 2, needsPassword: false })
  await expect(inspectInWorker({ ...pdf, bytes: Uint8Array.of(1) }, signal)).rejects.toMatchObject({ code: 'no-valido' })
  expect(workers.every((worker) => worker.terminated)).toBe(true)
})
