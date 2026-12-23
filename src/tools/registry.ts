import type { ToolDef } from '../core/types'
import { desbloquearPdf } from './desbloquear-pdf'
import { dividirPdf } from './dividir-pdf'
import { eliminarPaginas } from './eliminar-paginas'
import { jpgAPdf } from './jpg-a-pdf'
import { ordenarPaginas } from './ordenar-paginas'
import { pdfAJpg } from './pdf-a-jpg'
import { protegerPdf } from './proteger-pdf'
import { rotarPdf } from './rotar-pdf'
import { unirPdf } from './unir-pdf'

/** Herramientas que ya se pueden usar. */
export const registry: ToolDef<any>[] = [unirPdf, dividirPdf, eliminarPaginas, ordenarPaginas, jpgAPdf, pdfAJpg, rotarPdf, desbloquearPdf, protegerPdf]
