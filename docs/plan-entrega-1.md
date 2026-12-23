# Plan de Final Copy, entrega 1

Dec 22, 2026 · Himar

La entrega 1 deja publicada Final Copy con siete herramientas: Unir, Dividir, Eliminar páginas, Ordenar páginas, Rotar, JPG a PDF y PDF a JPG. También deja hecha la base que usarán las otras 15.

## Resumen

- **Objetivo:** publicar en GitHub Pages una web en español que haga esas siete tareas sin que los archivos salgan del dispositivo.
- **Arquitectura:** cada herramienta es un módulo con datos, opciones y una función que recibe archivos y devuelve archivos. Una pantalla común se ocupa de la carga, las contraseñas, el progreso, los errores y el resultado.
- **Tecnología:** TypeScript, Preact, Vite, @cantoo/pdf-lib, pdfjs-dist, client-zip, Vitest y Playwright.
- **Diseño que desarrolla:** [Diseño de la web de herramientas PDF](https://claude.ai/artifact/UXEnb8Mcj4XJUx9tFG9ntV).
- **Para quien lo ejecute:** seguir superpowers:executing-plans o superpowers:subagent-driven-development, tarea a tarea y marcando las casillas.

## Lo que hace falta de Himar

- [ ] Aprobar este plan. Hasta entonces no se escribe código.
- [ ] Crear en GitHub un repositorio **público** y vacío llamado `final-copy`, en la cuenta XavYan, y dar acceso a Claude.
- [ ] En ese repositorio, elegir «GitHub Actions» en Settings › Pages › Source.

## Reglas para todo el plan

- Nombre visible: `Final Copy`. Icono y logo: `FC`. Dirección: `https://xavyan.github.io/final-copy/`.
- Interfaz solo en español y solo con tema claro.
- Versiones fijas: @cantoo/pdf-lib 2.11.1, pdfjs-dist 6.5.438, client-zip 2.6.0, preact 11.3.0, vite 8.4.5, vitest 5.1.2, @playwright/test 1.66.1, typescript 7.1.2, @fontsource-variable/hanken-grotesk 5.3.1. Las demás dependencias de desarrollo quedan fijadas en package-lock.json. Node 22.13 o posterior.
- Ninguna petición a otros dominios. Fuentes y librerías se sirven desde la propia web.
- Los archivos solo están en memoria: no se usa `localStorage`, `IndexedDB` ni cookies.
- Colores: petróleo `#0b5563`, tinta `#17212b`, rotulador `#ffe45c`, mesa `#e6ebec`, línea `#cdd6d8`, texto secundario `#4d5b63`. Letra: Hanken Grotesk.
- Controles de 44 px como mínimo, contraste de 4,5:1 en el texto y uso completo con teclado. Todo lo que se arrastra tiene botones equivalentes.
- Debe funcionar a 390 px de ancho sin desplazamiento horizontal.
- Aviso a partir de 100 MB en total, sin impedir continuar.
- La portada muestra solo las herramientas ya disponibles, y crece con cada entrega.

## Casos que suelen fallar

Estos cinco casos tienen una prueba propia en la tarea indicada.

1. **PDF con restricciones pero sin contraseña de apertura:** se abre sin pedir nada (tarea 2).
2. **Formularios rellenados que se unen:** los valores escritos siguen viéndose (tarea 5).
3. **Documentos de 300 páginas en el móvil:** solo se dibujan las miniaturas cercanas a la pantalla (tarea 7).
4. **Páginas que ya venían giradas:** «solo horizontales» se decide por cómo se ven, no por su tamaño interno (tarea 9).
5. **Fotos de móvil con la orientación guardada aparte:** salen derechas en el PDF (tarea 11).

## Organización de archivos

| Ruta | Responsabilidad |
| --- | --- |
| `index.html`, `vite.config.ts` | Página única, política de seguridad y ruta base `/final-copy/` |
| `src/app.tsx`, `src/router.ts` | Qué pantalla se ve según el `#` de la dirección |
| `src/core/types.ts`, `src/core/errors.ts` | Tipos comunes y mensajes de error |
| `src/core/pdf.ts` | Abrir, comprobar y guardar PDF con pdf-lib |
| `src/core/render.ts` | Dibujar páginas con PDF.js |
| `src/core/pageRanges.ts`, `src/core/files.ts` | Rangos como `1,5-8`, nombres, tamaños y ZIP |
| `src/core/runner.ts`, `src/core/worker.ts` | Ejecutar una herramienta fuera de la interfaz, con progreso y cancelación |
| `src/ui/` | Portada, carga, contraseña, miniaturas, progreso y resultado |
| `src/tools/registry.ts` | Lista de herramientas disponibles |
| `src/tools/<id>/` | `index.ts` (datos), `run.ts` (proceso), `Options.tsx` (opciones) y `run.test.ts` |
| `tests/fixtures/make.ts` | PDF e imágenes de ejemplo creados por código |
| `e2e/` | Pruebas del recorrido completo en el navegador |
| `.github/workflows/web.yml` | Pruebas y publicación |

### Tipos comunes

Todas las tareas usan estos nombres, definidos en `src/core/types.ts`.

```ts
export type ToolGroup = 'Ordenar' | 'Optimizar' | 'Convertir' | 'Editar' | 'Seguridad'
export interface InputFile { id: string; name: string; mime: string; bytes: Uint8Array; password?: string; pageCount?: number }
export interface OutputFile { name: string; mime: string; bytes: Uint8Array }
export interface ToolResult { files: OutputFile[]; zipName?: string; warnings: string[] }
export interface RunContext { signal: AbortSignal; progress(done: number, total: number): void }
export type Run<O> = (files: InputFile[], options: O, ctx: RunContext) => Promise<ToolResult>
export interface OptionsProps<O> { files: InputFile[]; value: O; onChange(next: O): void }
export interface ToolDef<O = unknown> {
  id: string; name: string; group: ToolGroup; icon: string; keywords: string[]
  accept: string[]; minFiles: number; maxFiles: number
  runsIn: 'worker' | 'page'
  actionLabel: string
  defaults(files: InputFile[]): O
  validate(options: O, files: InputFile[]): string | null
  loadRun(): Promise<Run<O>>
  loadOptions(): Promise<ComponentType<OptionsProps<O>>>
}
```

### Mensajes de error

`src/core/errors.ts` exporta `class AppError extends Error { code: ErrorCode }` y `messageFor(code: ErrorCode): string`.

| Código | Mensaje |
| --- | --- |
| `no-valido` | Este archivo no es del tipo que necesita la herramienta. Elige otro. |
| `contrasena` | La contraseña no es correcta. Vuelve a escribirla. |
| `danado` | No se puede leer este PDF porque está dañado. Prueba con otra copia. |
| `memoria` | No hay memoria suficiente. Prueba con menos páginas o desde un ordenador. |
| `cancelado` | Has cancelado la operación. Tus archivos siguen aquí. |
| `inesperado` | Algo ha fallado y no se ha creado ningún archivo. Vuelve a intentarlo. |

## Tareas 1 a 4: la base

En todas las tareas el orden es el mismo: escribir la prueba, ver que falla, programar lo mínimo, ver que pasa y guardar el cambio con `git commit`. Las pruebas de `src/` se lanzan con `npx vitest run <archivo>` y las de `e2e/` con `npx playwright test <archivo>`.

### Tarea 1. Proyecto y portada publicada

**Archivos:** `package.json`, `.nvmrc`, `index.html`, `vite.config.ts`, `playwright.config.ts`, `src/main.tsx`, `src/app.tsx`, `src/router.ts`, `src/core/types.ts`, `src/tools/registry.ts`, `src/ui/Catalog.tsx`, `src/ui/Icon.tsx`, `src/ui/styles.css`, `public/favicon.svg`, `.github/workflows/web.yml`, `docs/diseno.md`, `docs/plan-entrega-1.md`.

**Produce:** `useRoute(): { toolId: string | null }`, `toolHref(id: string): string` (devuelve `#/unir-pdf`), `registry: ToolDef[]`, `searchTools(query: string, tools: ToolDef[]): ToolDef[]`.

- [ ] Crear el proyecto con las versiones fijas y copiar a `docs/` el diseño y este plan.
- [ ] Escribir `src/ui/Catalog.test.ts`, con una lista tools de ejemplo que incluye las siete herramientas de esta entrega:

```ts
expect(searchTools('paginas', tools).map(t => t.id)).toContain('eliminar-paginas')
expect(searchTools('PÁGINAS', tools)).toEqual(searchTools('paginas', tools))
expect(searchTools('juntar', tools).map(t => t.id)).toEqual(['unir-pdf'])
expect(searchTools('zzz', tools)).toEqual([])
```

- [ ] Programar `searchTools`: busca en nombre y `keywords`, sin mayúsculas ni acentos (`normalize('NFD')`).
- [ ] Programar la portada según la opción A de las maquetas, con el texto «Ninguna herramienta coincide con tu búsqueda» si no hay resultados. Los grupos sin herramientas no se muestran.
- [ ] Dirección desconocida: volver a la portada.
- [ ] Añadir a `index.html` la política de seguridad:

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
```

- [ ] Configurar Playwright con Chromium, Firefox y WebKit a 1280 × 860, y Chromium y WebKit a 390 × 844.
- [ ] Escribir `e2e/portada.spec.ts`: la portada carga, el buscador filtra y `scrollWidth <= clientWidth` a 390 px.
- [ ] Configurar el flujo de GitHub: en cada cambio, tipos, Vitest y Playwright; en `main`, además, publicar en Pages si todo pasa.
- [ ] Comprobar `npm run build && npx playwright test e2e/portada.spec.ts` y guardar.

### Tarea 2. Abrir PDF y archivos de ejemplo

**Archivos:** `src/core/pdf.ts`, `src/core/errors.ts`, `src/core/pdf.test.ts`, `tests/fixtures/make.ts`.

**Produce:** `openPdf(file: InputFile): Promise<PDFDocument>`, `inspectPdf(file: InputFile): Promise<{ pageCount: number; needsPassword: boolean }>`, `savePdf(doc: PDFDocument): Promise<Uint8Array>`, `makePdf(opts: { pages: number; size?: [number, number]; rotate?: number; userPassword?: string; ownerPassword?: string; formValue?: string }): Promise<Uint8Array>`. Cada página de ejemplo lleva el texto `Página N`.

- [ ] Escribir las pruebas, con `file()` como ayuda que envuelve unos bytes en un `InputFile`:

```ts
expect(await inspectPdf(file(await makePdf({ pages: 3 })))).toEqual({ pageCount: 3, needsPassword: false })
expect((await inspectPdf(file(await makePdf({ pages: 1, userPassword: 'abc' })))).needsPassword).toBe(true)
expect((await inspectPdf(file(await makePdf({ pages: 2, ownerPassword: 'x' }))))).toEqual({ pageCount: 2, needsPassword: false })
await expect(openPdf({ ...protegido, password: 'mala' })).rejects.toMatchObject({ code: 'contrasena' })
await expect(openPdf(file(new TextEncoder().encode('hola')))).rejects.toMatchObject({ code: 'no-valido' })
await expect(openPdf(file(pdf.slice(0, 200)))).rejects.toMatchObject({ code: 'danado' })
```

- [ ] Programar con `PDFDocument.load(bytes, { password, updateMetadata: false })`. Probar primero con la contraseña vacía. Es un PDF si `%PDF-` aparece en los primeros 1024 bytes.
- [ ] Comprobar que un PDF protegido, abierto con su contraseña y guardado con `savePdf`, se abre sin contraseña. Si pdf-lib no lo permite, parar y revisar la librería antes de seguir.
- [ ] Pasar las pruebas y guardar.

### Tarea 3. Rangos, nombres y ZIP

**Archivos:** `src/core/pageRanges.ts`, `src/core/files.ts` y sus pruebas.

**Produce:** `parsePages(text: string, pageCount: number): { pages: number[] } | { error: string }` (páginas desde 1, sin repetir y en orden de escritura), `formatPages(pages: number[]): string`, `baseName(name: string): string`, `uniqueNames(files: OutputFile[]): OutputFile[]`, `formatSize(bytes: number): string`, `zipFiles(files: OutputFile[]): Promise<Uint8Array>`.

- [ ] Escribir las pruebas:

```ts
expect(parsePages('1,5-8', 10)).toEqual({ pages: [1, 5, 6, 7, 8] })
expect(parsePages(' 3 - 4 , 3', 10)).toEqual({ pages: [3, 4] })
expect(parsePages('9-12', 10)).toEqual({ error: 'La página 12 no existe. El documento tiene 10.' })
expect(parsePages('8-5', 10)).toEqual({ error: 'El rango 8-5 está al revés.' })
expect(parsePages('a', 10)).toEqual({ error: 'Escribe páginas como 1,5-8.' })
expect(formatPages([1, 5, 6, 7, 8])).toBe('1,5-8')
expect(baseName('Informe.final.PDF')).toBe('Informe.final')
expect(uniqueNames([a, a]).map(f => f.name)).toEqual(['foto.jpg', 'foto (2).jpg'])
expect(formatSize(2_400_000)).toBe('2,4 MB')
```

- [ ] Programar las funciones. `zipFiles` usa `downloadZip` de client-zip y aplica antes `uniqueNames`.
- [ ] Pasar las pruebas y guardar.

### Tarea 4. Ejecutar, avanzar y cancelar

**Archivos:** `src/core/runner.ts`, `src/core/worker.ts`, `src/core/runner.test.ts`.

**Usa:** `ToolDef`, `AppError`. **Produce:** `runTool<O>(tool: ToolDef<O>, files: InputFile[], options: O, on: { progress(done: number, total: number): void }): { result: Promise<ToolResult>; cancel(): void }`.

- [ ] Escribir las pruebas con herramientas falsas en modo `page`:

```ts
expect((await runTool(ok, [f], {}, on).result).files).toHaveLength(1)
expect(progress).toHaveBeenLastCalledWith(3, 3)
await expect(cancelled.result).rejects.toMatchObject({ code: 'cancelado' })
await expect(runTool(boom, [f], {}, on).result).rejects.toMatchObject({ code: 'inesperado' })
await expect(runTool(oom, [f], {}, on).result).rejects.toMatchObject({ code: 'memoria' }) // RangeError
expect(f.bytes.byteLength).toBeGreaterThan(0) // el original sigue intacto
```

- [ ] Programar los dos modos. En `worker` se envía una copia de los bytes y cancelar termina el proceso; en `page` se usa `AbortController`. El trabajo identifica la herramienta por su `id` y carga su `run.ts` desde el registro.
- [ ] Pasar las pruebas y guardar.

## Tareas 5 a 8: pantalla común y páginas

### Tarea 5. Unir PDF, el proceso

**Archivos:** `src/tools/unir-pdf/index.ts`, `run.ts`, `run.test.ts`; `src/tools/registry.ts`.

**Usa:** `openPdf`, `savePdf`, `baseName`. **Produce:** `run: Run<{ order: string[] }>`, donde `order` son los `id` de los archivos. De 2 a 100 archivos. Resultado: `unido.pdf`.

- [ ] Escribir las pruebas, con `textOf(bytes)` como ayuda que lee el texto de cada página con la versión de PDF.js para Node:

```ts
expect(await textOf(out)).toEqual(['Página 1', 'Página 2', 'Página 1']) // A de 2 páginas y B de 1
expect(await textOf(outReves)).toEqual(['Página 1', 'Página 1', 'Página 2']) // order [B, A]
expect((await textOf(outFormulario)).join()).toContain('Himar') // valor de un campo rellenado
expect(result.warnings).toContain('protegido.pdf tenía contraseña y el resultado no la tiene.')
```

- [ ] Programar con `copyPages`. Si un documento tiene campos, aplicar antes `getForm().flatten()` y añadir el aviso «Los campos rellenables de {archivo} ahora son texto fijo.»
- [ ] Llamar a `ctx.progress` por archivo, pasar las pruebas y guardar.

### Tarea 6. Pantalla común de herramienta

**Archivos:** `src/ui/ToolScreen.tsx`, `FileDrop.tsx`, `FileList.tsx`, `PasswordDialog.tsx`, `Progress.tsx`, `ResultPanel.tsx`; `src/core/session.ts`; `src/tools/unir-pdf/Options.tsx`; `e2e/unir.spec.ts`.

**Usa:** `runTool`, `inspectPdf`, `messageFor`, `zipFiles`. **Produce:** `<ToolScreen tool={ToolDef} />`, `<FileList files onReorder onRemove />` y `session.carry(files: OutputFile[]): void` / `session.take(accept: string[]): InputFile[]` para seguir con otra herramienta.

- [ ] Escribir `e2e/unir.spec.ts` con estos recorridos:

| Recorrido | Qué se comprueba |
| --- | --- |
| Dos PDF y «Unir y descargar» | Se descarga `unido.pdf` con las páginas esperadas |
| Subir y bajar archivos con botones y teclado | El orden cambia en el resultado |
| Ordenar por nombre | `2.pdf` va antes que `10.pdf` |
| PDF protegido, contraseña mala y buena | Mensaje de `contrasena`; después continúa |
| Archivo que no es PDF | Mensaje de `no-valido`; los demás archivos se conservan |
| Cancelar | Mensaje de `cancelado`; los archivos siguen cargados |
| «Seguir con otra herramienta» | La siguiente herramienta se abre con el resultado cargado |
| Más de 100 MB (con el límite rebajado para la prueba) | Aparece el aviso y se puede continuar |

- [ ] Programar los estados `carga`, `ajustes`, `proceso` y `resultado`. El botón principal muestra `actionLabel` y se desactiva con el texto de `validate` debajo.
- [ ] En el resultado, descargar una vez de forma automática y ofrecer «Descargar otra vez», «Empezar de nuevo» y «Seguir con otra herramienta». Con varios archivos se descarga el ZIP `zipName`.
- [ ] Liberar con `URL.revokeObjectURL` al salir y anunciar progreso y errores con `aria-live`.
- [ ] Pasar las pruebas en los cinco navegadores configurados y guardar.

### Tarea 7. Miniaturas y Eliminar páginas

**Archivos:** `src/core/render.ts`, `src/ui/PageGrid.tsx`, `scripts/copy-assets.mjs`; `src/tools/eliminar-paginas/`; `e2e/eliminar.spec.ts`.

**Produce:** `openForRender(file: InputFile): Promise<RenderDoc>`, donde `RenderDoc` es `{ pageCount: number; size(page: number): Promise<[number, number]>; draw(page: number, canvas: HTMLCanvasElement, widthPx: number, signal: AbortSignal): Promise<void>; close(): void }`; `<PageGrid items: { key: string; file: InputFile; page: number; rotate: number; selected: boolean }[] onToggle onRange />`; `run: Run<{ pages: number[] }>`.

- [ ] Copiar a `public/pdfjs/` las carpetas `cmaps`, `standard_fonts`, `wasm` e `iccs` de pdfjs-dist, e indicarlas en `getDocument`.
- [ ] Escribir la prueba del proceso:

```ts
expect(await textOf(out)).toEqual(['Página 1', 'Página 3']) // de 3 páginas, pages [2]
expect(validate({ pages: [1, 2, 3] }, files)).toBe('Deja al menos una página.')
expect(validate({ pages: [] }, files)).toBe('Marca las páginas que quieres eliminar.')
expect(out.name).toBe('informe_sin-paginas.pdf')
```

- [ ] Programar `run` con `removePage` de atrás hacia delante sobre el documento original, para conservar formularios y marcadores.
- [ ] Escribir `e2e/eliminar.spec.ts`: marcar con clic, con `Shift` y con la caja `1,5-8`, que se actualizan entre sí; en un PDF de 300 páginas hay como máximo 40 `canvas` a la vez, también tras desplazarse al final.
- [ ] Programar `PageGrid` con `IntersectionObserver`: dibuja al acercarse y vacía el `canvas` al alejarse. Densidad máxima de píxeles, 2.
- [ ] Pasar las pruebas y guardar.

### Tarea 8. Ordenar páginas

**Archivos:** `src/tools/ordenar-paginas/`; `src/ui/PageGrid.tsx` (añadir `onMove(from: number, to: number)`); `e2e/ordenar.spec.ts`.

**Produce:** `run: Run<{ sequence: { fileId: string; page: number }[] }>`. De 1 a 20 archivos. Resultado: `{primer archivo}_ordenado.pdf`.

- [ ] Escribir la prueba:

```ts
expect(await textOf(out)).toEqual(['Página 3', 'Página 1']) // sequence [A3, A1]
expect(validate({ sequence: [] }, files)).toBe('Deja al menos una página.')
```

- [ ] Programar con `copyPages`, abriendo cada documento una sola vez y con el mismo tratamiento de formularios que en Unir.
- [ ] Escribir `e2e/ordenar.spec.ts`: mover arrastrando, mover con los botones «Mover antes» y «Mover después», quitar una página, añadir otro PDF y «Restablecer».
- [ ] Pasar las pruebas y guardar.

## Tareas 9 a 13: giro, división, imágenes y cierre

### Tarea 9. Rotar PDF

**Archivos:** `src/tools/rotar-pdf/`; `e2e/rotar.spec.ts`.

**Produce:** `run: Run<{ turns: Record<string, number[]> }>`: por cada archivo, los grados añadidos a cada página (0, 90, 180 o 270); y `applyTurn(turns: number[], sizes: [number, number][], delta: 90 | -90, filter: 'todas' | 'verticales' | 'horizontales'): number[]`, donde `sizes` son las medidas tal como se ven. De 1 a 20 archivos. Resultado: `{archivo}_rotado.pdf`, o el ZIP `rotados.zip`.

- [ ] Escribir las pruebas:

```ts
expect(anglesOf(out)).toEqual([90, 0]) // turns [90, 0]
expect(anglesOf(outYaGirado)).toEqual([180]) // página que venía a 90, más 90
expect(applyTurn([0, 0], [[595, 842], [842, 595]], 90, 'horizontales')).toEqual([0, 90])
expect(applyTurn([270], [[595, 842]], 90, 'todas')).toEqual([0])
expect(await visibleSize(makePdf({ pages: 1, size: [595, 842], rotate: 90 }))).toEqual([842, 595])
```

- [ ] Programar con `setRotation(degrees((actual + añadido) % 360))` sobre el documento original.
- [ ] Escribir `e2e/rotar.spec.ts`: girar todas, girar una desde su miniatura, filtrar por orientación y «Restablecer».
- [ ] Pasar las pruebas y guardar.

### Tarea 10. Dividir PDF

**Archivos:** `src/tools/dividir-pdf/`, con `plan.ts` y `plan.test.ts`; `e2e/dividir.spec.ts`.

**Produce:**

```ts
export type SplitOptions =
  | { mode: 'rangos'; ranges: [number, number][]; merge: boolean }
  | { mode: 'cada'; every: number }
  | { mode: 'paginas'; pages: number[]; merge: boolean }
  | { mode: 'tamano'; maxBytes: number }
export function planSplit(o: Exclude<SplitOptions, { mode: 'tamano' }>, pageCount: number): number[][]
```

- [ ] Escribir las pruebas:

```ts
expect(planSplit({ mode: 'cada', every: 2 }, 5)).toEqual([[1, 2], [3, 4], [5]])
expect(planSplit({ mode: 'rangos', ranges: [[1, 2], [4, 5]], merge: true }, 5)).toEqual([[1, 2, 4, 5]])
expect(planSplit({ mode: 'paginas', pages: [1, 3], merge: false }, 5)).toEqual([[1], [3]])
expect(porTamano.files.every(f => f.bytes.length <= maxBytes)).toBe(true)
expect(paginasDe(porTamano)).toEqual([1, 2, 3, 4, 5, 6]) // todas, sin repetir y en orden
expect(paginaGrande.warnings).toContain('La página 2 supera por sí sola el tamaño máximo.')
expect(names).toEqual(['informe_1-2.pdf', 'informe_3-4.pdf', 'informe_5.pdf'])
```

- [ ] Programar los tres modos con `planSplit`. Para el tamaño, buscar por bisección el tramo más largo que cabe, guardar y seguir desde la página siguiente.
- [ ] Programar las opciones en tres pestañas (Rango, Páginas y Tamaño) y mostrar cuántos PDF saldrán, salvo en Tamaño, donde se sabe al terminar.
- [ ] Escribir `e2e/dividir.spec.ts` con un recorrido por pestaña y la descarga de `informe_dividido.zip`.
- [ ] Pasar las pruebas y guardar.

### Tarea 11. JPG a PDF

**Archivos:** `src/tools/jpg-a-pdf/`, con `layout.ts` y `layout.test.ts`; `e2e/jpg-a-pdf.spec.ts`.

**Produce:** `run: Run<{ order: string[]; orientation: 'vertical' | 'horizontal'; size: 'ajustado' | 'a4' | 'carta'; margin: 0 | 20 | 40; merge: boolean }>`; `place(image: [number, number], o): { page: [number, number]; x: number; y: number; width: number; height: number }`, en puntos. Acepta JPG y PNG, de 1 a 100. Se ejecuta en modo `page`.

- [ ] Escribir las pruebas:

```ts
expect(place([800, 400], a4Vertical)).toMatchObject({ page: [595.28, 841.89], width: 555.28, height: 277.64 }) // margen 20
expect(place([800, 400], a4Horizontal).page).toEqual([841.89, 595.28])
expect(place([800, 400], cartaVertical).page).toEqual([612, 792])
expect(place([800, 400], ajustadoSinMargen)).toEqual({ page: [600, 300], x: 0, y: 0, width: 600, height: 300 })
```

- [ ] Programar `place`: la imagen se centra y se escala para caber, sin deformarla. En «Ajustado», 1 píxel equivale a 0,75 puntos y se ignora la orientación.
- [ ] Escribir `e2e/jpg-a-pdf.spec.ts`: una foto con orientación EXIF 6 sale vertical y con la esquina roja de muestra arriba a la izquierda; un PNG transparente conserva la transparencia; dos imágenes sin unir dan un ZIP; una imagen rota muestra `no-valido`.
- [ ] Programar la carga: un JPG sin giro se incrusta tal cual con `embedJpg`; con giro, se redibuja con `createImageBitmap` y se guarda con calidad 0,92. Los PNG usan `embedPng`.
- [ ] Nombres: `imagenes.pdf` al unir varias, o el nombre de la imagen. Pasar las pruebas y guardar.

### Tarea 12. PDF a JPG

**Archivos:** `src/core/render.ts` (añadir `toJpg` e `images`); `src/tools/pdf-a-jpg/`; `e2e/pdf-a-jpg.spec.ts`.

**Produce:** `RenderDoc.toJpg(page: number, dpi: number, quality: number): Promise<{ bytes: Uint8Array; reduced: boolean }>`, `RenderDoc.images(page: number): Promise<{ key: string; bytes: Uint8Array }[]>` y `run: Run<{ mode: 'paginas' | 'imagenes'; quality: 'normal' | 'alta' }>`. De 1 a 10 archivos, en modo `page`.

- [ ] Escribir `e2e/pdf-a-jpg.spec.ts`:

| Caso | Resultado |
| --- | --- |
| Página A4, calidad normal (150 ppp, 0,85) | JPG de 1240 × 1754 píxeles, con 2 píxeles de tolerancia |
| Página A4, calidad alta (300 ppp, 0,92) | JPG de 2480 × 3508 píxeles, con la misma tolerancia |
| PDF de 3 páginas | ZIP `informe_jpg.zip` con `informe_001.jpg` a `informe_003.jpg` |
| Página enorme | Se reduce hasta 16 777 216 píxeles, con aviso |
| Extraer imágenes, con una imagen repetida en dos páginas | Un solo JPG |
| Extraer imágenes sin ninguna | Aviso «Este PDF no contiene imágenes.» y ningún archivo |

- [ ] Programar `toJpg` con fondo blanco y `canvas.toBlob`. Soltar cada `canvas` antes de pasar a la página siguiente.
- [ ] Programar `images` a partir de `getOperatorList` y las operaciones `paintImageXObject`, sin contar las menores de 16 píxeles de lado.
- [ ] Pasar las pruebas y guardar.

### Tarea 13. Revisión final y publicación

**Archivos:** `e2e/privacidad.spec.ts`, `e2e/accesibilidad.spec.ts`, `README.md`.

- [ ] `privacidad.spec.ts`: usar las siete herramientas y comprobar que no hay peticiones a otros dominios, ni nada guardado en `localStorage`, `IndexedDB` o cookies.
- [ ] `accesibilidad.spec.ts`: cero errores de `@axe-core/playwright` en la portada y en cada herramienta, a los dos tamaños; recorrido completo de Unir solo con teclado.
- [ ] Comprobar a 390 px, en cada herramienta, que no hay desplazamiento horizontal y que el botón principal está a la vista.
- [ ] Escribir el `README.md` con qué es, cómo arrancarla, cómo añadir una herramienta y qué licencias usa.
- [ ] Pasar todas las pruebas, publicar y repetir Unir en la dirección real.
- [ ] Himar prueba la web en su móvil y su ordenador con archivos propios.

## Las otras tres entregas

Cada entrega tendrá su propio plan para aprobar, escrito al terminar la anterior. Así se apoya en código que ya funciona y no en suposiciones.

| Entrega | Herramientas | Qué hay que comprobar primero |
| --- | --- | --- |
| 2 | Números de página, Marca de agua, Recortar, Comprimir, Proteger, Desbloquear, Reparar | Que qpdf-wasm cifra, descifra y repara en Safari del iPhone; cuánto reduce Comprimir en PDF reales |
| 3 | Editar, Firmar, Formularios, Censurar | Que el texto censurado no se puede recuperar; el manejo táctil del editor |
| 4 | Escanear, OCR, Comparar, PDF a Markdown | Velocidad y memoria del OCR en el móvil; permiso de cámara en iPhone y Android |
