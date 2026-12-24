import type { ToolGroup, ToolInfo } from '../core/types'

export const groups: ToolGroup[] = ['Ordenar', 'Optimizar', 'Convertir', 'Editar', 'Seguridad']

const sheet = 'M6 3h8l4 4v14H6z'

/** Herramientas de esta entrega, en el orden de la portada. */
export const toolInfos = [
  {
    id: 'unir-pdf',
    name: 'Unir PDF',
    group: 'Ordenar',
    icon: 'M3 4h8v10H3zM13 10h8v10h-8zM8 17v3h3',
    keywords: ['juntar', 'combinar', 'fusionar', 'varios'],
  },
  {
    id: 'dividir-pdf',
    name: 'Dividir PDF',
    group: 'Ordenar',
    icon: 'M4 3h16v6H4zM4 15h16v6H4zM3 12h3M10 12h4M18 12h3',
    keywords: ['separar', 'extraer', 'cortar', 'páginas', 'rangos', 'tamaño'],
  },
  {
    id: 'eliminar-paginas',
    name: 'Eliminar páginas',
    group: 'Ordenar',
    icon: `${sheet}M9.5 11.500l5 5M14.500 11.500l-5 5`,
    keywords: ['borrar', 'quitar', 'hojas'],
  },
  {
    id: 'ordenar-paginas',
    name: 'Ordenar páginas',
    group: 'Ordenar',
    icon: 'M4 4h6v8H4zM14 12h6v8h-6zM14 7h5M17 5l2 2-2 2M10 17H5M7 15l-2 2 2 2',
    keywords: ['mover', 'reorganizar', 'cambiar', 'hojas'],
  },
  {
    id: 'comprimir-pdf',
    name: 'Comprimir PDF',
    group: 'Optimizar',
    icon: 'M4 9h5V4M9 9L4 4M20 9h-5V4M15 9l5-5M4 15h5v5M9 15l-5 5M20 15h-5v5M15 15l5 5',
    keywords: ['reducir', 'tamaño', 'peso', 'pequeño', 'ligero', 'optimizar', 'correo'],
  },
  {
    id: 'reparar-pdf',
    name: 'Reparar PDF',
    group: 'Optimizar',
    icon: `${sheet}M13 9l-3 4h4l-3 4`,
    keywords: ['dañado', 'roto', 'recuperar', 'arreglar', 'estropeado', 'corrupto', 'no se abre'],
  },
  {
    id: 'jpg-a-pdf',
    name: 'JPG a PDF',
    group: 'Convertir',
    icon: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
    keywords: ['imagen', 'imágenes', 'foto', 'png', 'jpeg', 'convertir'],
  },
  {
    id: 'pdf-a-jpg',
    name: 'PDF a JPG',
    group: 'Convertir',
    icon: `${sheet}M8 18l3-4 2 2 1.500-2 1.500 4`,
    keywords: ['imagen', 'imágenes', 'foto', 'jpeg', 'extraer', 'convertir'],
  },
  {
    id: 'rotar-pdf',
    name: 'Rotar PDF',
    group: 'Editar',
    icon: 'M19 12a7 7 0 1 1-2-5M17 3v4h-4',
    keywords: ['girar', 'voltear', 'orientación', 'horizontal', 'vertical'],
  },
  {
    id: 'numeros-de-pagina',
    name: 'Números de página',
    group: 'Editar',
    icon: `${sheet}M10.500 13.500l2-1.500v6`,
    keywords: ['numerar', 'numeración', 'paginar', 'folio', 'pie', 'cabecera'],
  },
  {
    id: 'marca-de-agua',
    name: 'Marca de agua',
    group: 'Editar',
    icon: `${sheet}M12 10c2 2.500 3 3.800 3 5.200a3 3 0 0 1-6 0c0-1.400 1-2.700 3-5.200z`,
    keywords: ['sello', 'borrador', 'copia', 'logotipo', 'logo', 'confidencial', 'imagen', 'fondo'],
  },
  {
    id: 'recortar-pdf',
    name: 'Recortar PDF',
    group: 'Editar',
    icon: 'M7 3v14h14M3 7h14v14',
    keywords: ['márgenes', 'cortar', 'encuadrar', 'recorte', 'bordes', 'tamaño'],
  },
  {
    id: 'desbloquear-pdf',
    name: 'Desbloquear PDF',
    group: 'Seguridad',
    icon: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.500-2M12 15v2',
    keywords: ['contraseña', 'clave', 'quitar', 'restricciones', 'permisos', 'abrir'],
  },
  {
    id: 'proteger-pdf',
    name: 'Proteger PDF',
    group: 'Seguridad',
    icon: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
    keywords: ['contraseña', 'clave', 'cifrar', 'bloquear', 'restricciones', 'permisos', 'imprimir', 'copiar'],
  },
] as const satisfies ToolInfo[]

export type ToolId = (typeof toolInfos)[number]['id']

export function infoOf(id: ToolId): ToolInfo {
  return toolInfos.find((t) => t.id === id)!
}
