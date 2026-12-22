import type { ToolDef } from '../core/types'
import { unirPdf } from './unir-pdf'

/** Herramientas que ya se pueden usar. */
export const registry: ToolDef<any>[] = [unirPdf]
