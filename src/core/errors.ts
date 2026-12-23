const messages = {
  'no-valido': 'Este archivo no es del tipo que necesita la herramienta. Elige otro.',
  contrasena: 'La contraseña no es correcta. Vuelve a escribirla.',
  danado: 'No se puede leer este PDF porque está dañado. Prueba con otra copia.',
  cifrado: 'Este PDF está protegido de una forma que la web no sabe abrir, por ejemplo con un certificado.',
  irreparable: 'No se ha podido recuperar ninguna página. Prueba con otra copia del archivo.',
  memoria: 'No hay memoria suficiente. Prueba con menos páginas o desde un ordenador.',
  cancelado: 'Has cancelado la operación. Tus archivos siguen aquí.',
  recarga: 'Falta una parte de la web, por un corte de conexión o porque hay una versión nueva. Recarga la página.',
  inesperado: 'Algo ha fallado y no se ha creado ningún archivo. Vuelve a intentarlo.',
}

export type ErrorCode = keyof typeof messages

export function messageFor(code: ErrorCode): string {
  return messages[code]
}

export class AppError extends Error {
  readonly code: ErrorCode
  /** El archivo que falla, si hay varios y no se sabría cuál es. */
  readonly fileName?: string

  constructor(code: ErrorCode, { fileName, ...options }: ErrorOptions & { fileName?: string } = {}) {
    super(fileName ? `${fileName}: ${messageFor(code)}` : messageFor(code), options)
    this.name = 'AppError'
    this.code = code
    this.fileName = fileName
  }
}

/** Los navegadores avisan de la falta de memoria con errores normales y textos distintos. */
export function isMemoryError(error: unknown): boolean {
  return error instanceof Error && /allocat|out of memory/i.test(error.message)
}

/** Convierte cualquier fallo de una herramienta en uno de los que sabe explicar la web. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error
  // Cada navegador lo dice a su manera cuando no puede descargar un trozo de la web.
  if (error instanceof Error && /dynamically imported module|importing a module|unable to preload/i.test(error.message)) {
    return new AppError('recarga', { cause: error })
  }
  // Pedir una lista más grande de lo posible da un RangeError. Otros fallos también, y no son lo mismo.
  const tooBig = error instanceof RangeError && /array.*(length|size)|too large/i.test(error.message)
  return new AppError(tooBig || isMemoryError(error) ? 'memoria' : 'inesperado', { cause: error })
}
