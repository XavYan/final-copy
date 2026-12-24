import type { ComponentType } from 'preact'

export type ToolGroup = 'Ordenar' | 'Optimizar' | 'Convertir' | 'Editar' | 'Seguridad'

export interface InputFile {
  id: string
  name: string
  mime: string
  bytes: Uint8Array
  password?: string
  pageCount?: number
  /** Ancho y alto de cada página, tal como se ve. */
  pageSizes?: [number, number][]
  /** Ancho y alto en píxeles, si es una imagen, tal como se ve. */
  imageSize?: [number, number]
}

export interface OutputFile {
  name: string
  mime: string
  bytes: Uint8Array
}

export interface ToolResult {
  files: OutputFile[]
  zipName?: string
  /** Lo que se ha hecho con cada archivo, cuando hay algo que contar. */
  notes?: string[]
  warnings: string[]
}

export interface RunContext {
  signal: AbortSignal
  progress(done: number, total: number): void
}

export type Run<O> = (files: InputFile[], options: O, ctx: RunContext) => Promise<ToolResult>

export interface OptionsProps<O> {
  files: InputFile[]
  value: O
  onChange(next: O): void
  /** Cambia el orden de los archivos o quita alguno. */
  onFiles(next: InputFile[]): void
  /** Abre el selector para añadir archivos, o cambiar el único que hay. */
  onPick(): void
}

/** Lo que necesita la portada para mostrar una herramienta. */
export interface ToolInfo {
  id: string
  name: string
  group: ToolGroup
  /** Trazado SVG sobre una cuadrícula de 24 × 24. */
  icon: string
  keywords: string[]
}

export interface ToolDef<O = unknown> extends ToolInfo {
  accept: string[]
  minFiles: number
  maxFiles: number
  runsIn: 'worker' | 'page'
  /** Si la carga acepta también los PDF dañados. Sin ella, es «estricto». */
  intake?: 'estricto' | 'tolerante'
  actionLabel: string
  defaults(files: InputFile[]): O
  /** Adapta las opciones cuando cambian los archivos. Sin ella, vuelven a las iniciales. */
  adapt?(options: O, files: InputFile[]): O
  /** Devuelve el motivo por el que no se puede ejecutar, o null. */
  validate(options: O, files: InputFile[]): string | null
  loadRun(): Promise<Run<O>>
  /** Devuelve un componente con dos partes: `.desk`, la mesa de trabajo, y `.side`, los ajustes. */
  loadOptions(): Promise<ComponentType<OptionsProps<O>>>
}
