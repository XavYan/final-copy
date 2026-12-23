import type { ToolDef } from '../core/types'
import { eliminarPaginas } from './eliminar-paginas'
import { ordenarPaginas } from './ordenar-paginas'
import { unirPdf } from './unir-pdf'

/** Herramientas que ya se pueden usar. */
export const registry: ToolDef<any>[] = [unirPdf, eliminarPaginas, ordenarPaginas]
