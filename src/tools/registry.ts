import type { ToolDef } from '../core/types'
import { comprimirPdf } from './comprimir-pdf'
import { desbloquearPdf } from './desbloquear-pdf'
import { dividirPdf } from './dividir-pdf'
import { eliminarPaginas } from './eliminar-paginas'
import { jpgAPdf } from './jpg-a-pdf'
import { marcaDeAgua } from './marca-de-agua'
import { numerosDePagina } from './numeros-de-pagina'
import { ordenarPaginas } from './ordenar-paginas'
import { pdfAJpg } from './pdf-a-jpg'
import { protegerPdf } from './proteger-pdf'
import { recortarPdf } from './recortar-pdf'
import { repararPdf } from './reparar-pdf'
import { rotarPdf } from './rotar-pdf'
import { unirPdf } from './unir-pdf'

/** Herramientas que ya se pueden usar. */
export const registry: ToolDef<any>[] = [unirPdf, dividirPdf, eliminarPaginas, ordenarPaginas, comprimirPdf, repararPdf, jpgAPdf, pdfAJpg, rotarPdf, numerosDePagina, marcaDeAgua, recortarPdf, desbloquearPdf, protegerPdf]
