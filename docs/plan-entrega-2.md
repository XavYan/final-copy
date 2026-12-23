# Plan de Final Copy, entrega 2

Dec 23, 2026 · Himar

La entrega 2 añade siete herramientas a la web publicada: Números de página, Marca de agua, Recortar, Comprimir, Proteger, Desbloquear y Reparar. Con ellas habrá 14 de las 22.

## Resumen

- **Objetivo:** que esas siete herramientas funcionen con el mismo recorrido que las actuales, sin que los archivos salgan del dispositivo.
- **Arquitectura:** cada herramienta es un módulo en `src/tools/`, como en la entrega 1. Lo que comparten va a `src/core/` y `src/ui/`.
- **Tecnología:** la que ya hay. No se añade ninguna librería.
- **Diseño que desarrolla:** [Diseño de la web de herramientas PDF](https://claude.ai/artifact/UXEnb8Mcj4XJUx9tFG9ntV), también en `docs/diseno.md`.
- **Para quien lo ejecute:** seguir superpowers:subagent-driven-development o superpowers:executing-plans, tarea a tarea y marcando las casillas, con la auditoría que se describe abajo.

### Un cambio respecto al diseño: qpdf-wasm no se usa

El diseño asignaba Proteger, Desbloquear y Reparar a qpdf-wasm. Al probarla el 23 de diciembre no reparó ninguno de los PDF dañados de muestra, salvo uno que solo tenía texto suelto delante. pdf-lib, que la web ya usa, hace los tres trabajos.

| Prueba, en el ordenador de desarrollo | qpdf-wasm 0.3.1 | pdf-lib 2.11.1 |
| --- | --- | --- |
| Abrir 12 PDF con daños distintos | 1 | 11; de un archivo cortado como el que falta se rescataron 3 de 6 páginas |
| Quitar cifrados RC4 de 40 y 128 bits, AES de 128 y de 256 | No se midió: creó las muestras | Los 12 casos, con las dos contraseñas |
| Cifrar con AES de 256 bits | Sí | Sí; qpdf y PDF.js abren el resultado, también con `ñ` y `€` |
| Lo que añade a la web | 1,3 MB | Nada |

Cifrar 100 MB tardó unos 11 segundos. En un móvil será más lento, y falta medirlo.

### Cuánto reduce Comprimir

Solo se ha medido con una página A4 inventada, escaneada a 300 ppp, con texto y manchas de color: 2,2 MB. No es una promesa para los archivos de Himar.

| Nivel | Resolución máxima | Calidad JPG | Resultado |
| --- | --- | --- | --- |
| Baja | 220 ppp | 0,82 | 0,79 MB |
| Recomendada | 150 ppp | 0,72 | 0,38 MB |
| Extrema | 96 ppp | 0,50 | 0,14 MB |

Un PDF que solo tiene texto apenas se reducirá.

### Lo que hace falta de Himar

- [x] Aprobar este plan. Hasta entonces no se escribe código.
- [ ] Al terminar, dar el visto bueno para publicar y probar las siete herramientas con archivos propios.

### Auditoría de cada tarea

1. Claude programa la tarea en la rama `claude/project-thread-847sd3` y pasa sus pruebas.
2. Un agente nuevo, que no ha programado nada, recibe la tarea, el diseño y los cambios. Solo busca fallos: no arregla ni propone mejoras fuera de la tarea.
3. Si encuentra fallos, Claude los corrige y el auditor vuelve a mirar.
4. La tarea siguiente empieza solo con su «visto bueno» por escrito y con las pruebas de GitHub en verde, que incluyen Firefox y Safari (WebKit).

Nada llega a `main` durante el desarrollo, porque eso publica la web.

## Reglas para todo el plan

- Siguen en vigor las reglas de la [entrega 1](https://claude.ai/artifact/CoPYbfSNXiHtobKKo4cXKj): solo español, tema claro, colores, 44 px por control, contraste de 4,5:1, 390 px de ancho sin desplazamiento horizontal y uso completo con teclado.
- Ninguna petición a otros dominios y nada guardado en el navegador. Las contraseñas solo viven en memoria y no aparecen en avisos ni en la consola.
- Versiones: las de `package.json`, sin dependencias nuevas.
- Lo que se pierda o cambie en el resultado se avisa. Un PDF dañado nunca se entrega como si estuviera bien.
- Las medidas de página son las que se ven: con el giro aplicado y dentro del recorte.
- Las herramientas nuevas trabajan con `runsIn: 'worker'`, para que se puedan cancelar.
- Cada herramienta añade su ficha a `src/tools/info.ts`, su entrada a `src/tools/registry.ts` y su preparación a `e2e/tools.ts`. Así entra en las pruebas de privacidad, accesibilidad y móvil.
- Dentro de su grupo, el orden de la portada es: Comprimir, Reparar; Rotar, Números de página, Marca de agua, Recortar; Desbloquear, Proteger.

## Casos que suelen fallar

Cada caso tiene una prueba propia en la tarea indicada.

1. **Páginas giradas o ya recortadas:** el número sale derecho y en la esquina que se ve (tarea 6).
2. **PDF/A, frecuente en documentos oficiales:** se puede proteger, con aviso de que deja de cumplir esa norma (tarea 2).
3. **PDF cortado y además cifrado:** se dice que no se puede recuperar, en vez de entregar páginas en blanco (tarea 3).
4. **Imágenes con transparencia o en CMYK:** Comprimir no les cambia los colores (tarea 5).
5. **Un logotipo usado pequeño en una página y grande en otra:** se reduce según el uso más grande (tarea 4).

## Organización de archivos

| Ruta | Responsabilidad |
| --- | --- |
| `src/core/pdf.ts`, `errors.ts`, `warnings.ts` (cambian) | Saber si un PDF está protegido, y los mensajes nuevos |
| `src/core/pdfa.ts` | Quitar la marca de PDF/A |
| `src/core/repair.ts` | Reconstruir un PDF dañado y contar lo perdido |
| `src/core/imageUses.ts` | A qué tamaño se ve cada imagen del documento |
| `src/core/imageData.ts` | Leer los píxeles de una imagen incrustada |
| `src/core/jpegCodec.ts` | Reducir una imagen y guardarla en JPG con el navegador |
| `src/core/compress.ts` | Aplicar un nivel de compresión a un documento |
| `src/core/frame.ts` | Pasar de la página que se ve a sus coordenadas internas, y estampar encima o debajo |
| `src/core/letters.ts` | Las tres letras y los caracteres que admiten |
| `src/ui/PasswordField.tsx`, `ColorField.tsx`, `PositionPicker.tsx`, `CropArea.tsx` | Controles nuevos |
| `src/ui/PageGrid.tsx` (cambia) | `PreviewGrid`: miniaturas con la marca dibujada encima |
| `src/tools/<id>/` | `index.ts`, `Options.tsx`, `run.ts` y `run.test.ts` de cada herramienta |

### Cambios en los tipos comunes

En `src/core/types.ts`:

```ts
export interface ToolResult { files: OutputFile[]; zipName?: string; warnings: string[]; notes?: string[] }
export interface ToolDef<O> { /* lo actual */ intake?: 'estricto' | 'tolerante' }
```

`notes` son datos buenos del resultado, como el ahorro; se muestran encima de los avisos y sin su color. `intake` indica si la carga rechaza los PDF dañados; sin él, es `'estricto'`.

## Tareas 1 a 3: contraseñas y archivos dañados

En todas las tareas el orden es el mismo: escribir la prueba, ver que falla, programar lo mínimo, ver que pasa y guardar con `git commit`. Las pruebas de `src/` se lanzan con `npx vitest run <archivo>`. Las de `e2e/`, con `npm run build && npx playwright test <archivo> --trace off`. Cada tarea termina con la auditoría.

### Tarea 1. Desbloquear PDF

**Archivos:** `src/tools/desbloquear-pdf/`; `src/core/pdf.ts`, `errors.ts`, `warnings.ts`; `tests/fixtures/make.ts`; `e2e/desbloquear.spec.ts`; `docs/diseno.md`, `docs/plan-entrega-2.md`.

**Produce:** `isProtected(file: InputFile): Promise<boolean>`, `signatureWarnings(doc: PDFDocument, name: string): string[]`, `run: Run<Record<string, never>>`, y en `makePdf` las opciones `algorithm?: EncryptionAlgorithm` y `permissions?`. De 1 a 20 archivos. Resultado: `{archivo}_desbloqueado.pdf`, o el ZIP `desbloqueados.zip`. Botón: «Desbloquear y descargar».

- [x] Copiar este plan a `docs/` y cambiar en `docs/diseno.md` la fila de qpdf-wasm: pdf-lib protege, desbloquea y repara.
- [x] Escribir las pruebas. La primera se repite con `RC4-40`, `RC4-128`, `AES-128` y `AES-256`:

```ts
expect(await textOf(out)).toEqual(['Página 1', 'Página 2']) // abierto con 'abc' y leído sin contraseña
expect(await isProtected(file(out))).toBe(false)
expect(await isProtected(file(await makePdf({ pages: 1, ownerPassword: 'x' })))).toBe(true) // solo restricciones
expect(conUnoLibre.warnings).toContain('libre.pdf no estaba protegido y no está en el resultado.')
expect(todosLibres.files).toEqual([])
expect(result.warnings.join()).not.toContain('tenía contraseña') // es justo lo que se pidió
await expect(openPdf(conCertificado)).rejects.toMatchObject({ code: 'cifrado' })
```

- [x] Programar `isProtected` abriendo sin descifrar (`ignoreEncryption: true`) y mirando `isEncrypted`.
- [x] Añadir el código `cifrado`: «Este PDF está protegido de una forma que la web no sabe abrir, por ejemplo con un certificado.» `conCertificado` es una muestra con `/Filter /Adobe.PubSec`.
- [x] Programar `run` con `openPdf` y `savePdf`. Conserva el aviso de firma digital.
- [x] Escribir `e2e/desbloquear.spec.ts`: contraseña mala y luego buena, archivo solo con restricciones y archivo sin proteger. Pasar las pruebas y guardar.

### Tarea 2. Proteger PDF

**Archivos:** `src/tools/proteger-pdf/`; `src/core/pdfa.ts`; `src/ui/PasswordField.tsx`; `e2e/proteger.spec.ts`.

**Usa:** `openPdf`, `savePdf`, `isProtected`. **Produce:** `dropPdfaClaim(doc: PDFDocument): boolean`, `<PasswordField label value onInput error? />` con un botón «Mostrar», y:

```ts
export interface ProtectOptions {
  open: string; openAgain: string
  owner: string; ownerAgain: string
  forbid: { print: boolean; copy: boolean; edit: boolean }
}
```

De 1 a 20 archivos, todos con la misma contraseña. Resultado: `{archivo}_protegido.pdf`, o `protegidos.zip`. Botón: «Proteger y descargar».

- [x] Escribir las pruebas de `validate`, en este orden de prioridad:

| Caso | Mensaje |
| --- | --- |
| Sin contraseña ni restricciones | Escribe una contraseña de apertura o elige alguna restricción. |
| `open` y `openAgain` distintas | Las dos contraseñas de apertura no coinciden. |
| Restricciones sin `owner` | Escribe la contraseña de permisos. |
| `owner` y `ownerAgain` distintas | Las dos contraseñas de permisos no coinciden. |
| `owner` igual que `open` | La contraseña de permisos tiene que ser distinta de la de apertura. |
| Más de 127 bytes en UTF-8 | La contraseña es demasiado larga. |

- [x] Escribir las pruebas del proceso, con `permissionsOf` como ayuda que usa `getPermissions()` de PDF.js:

```ts
await expect(openPdf(file(out))).rejects.toMatchObject({ code: 'contrasena' })
expect((await openPdf({ ...file(out), password: 'ñandú€' })).getPageCount()).toBe(2)
expect(latin1(out)).toContain('/AESV3') // AES de 256 bits
expect(await permissionsOf(sinImprimir)).not.toContain(PermissionFlag.PRINT)
expect(await permissionsOf(sinCopiar)).toContain(PermissionFlag.PRINT_HIGH_QUALITY)
expect(await permissionsOf(todoProhibido)).toContain(PermissionFlag.COPY_FOR_ACCESSIBILITY)
expect(pdfa.warnings).toContain('oficio.pdf deja de cumplir la norma PDF/A, que no permite contraseñas.')
expect(tituloXmpDe(pdfa)).toBe('Oficio') // solo se quita la marca de PDF/A
```

- [x] Programar `run` con `doc.encrypt`. Al permitir imprimir se pasa `printing: 'highResolution'`, porque `true` solo permite baja calidad. «No permitir editar» niega `modifying`, `annotating`, `fillingForms` y `documentAssembly`. `contentAccessibility` siempre es `true`.
- [x] Programar `dropPdfaClaim`, que quita del XMP las propiedades `pdfaid:`, como elemento o como atributo. Sin eso, pdf-lib se niega a cifrar.
- [x] Programar las opciones. Textos fijos: «Si olvidas la contraseña, no se puede recuperar.» y «Algunos lectores de PDF ignoran estas restricciones.» La contraseña de permisos solo aparece si hay alguna restricción.
- [x] Escribir `e2e/proteger.spec.ts`: proteger, seguir con Desbloquear, escribir la contraseña y leer el texto. Pasar las pruebas y guardar.

### Tarea 3. Reparar PDF

**Archivos:** `src/core/repair.ts`, `repair.test.ts`; `src/tools/reparar-pdf/`; `src/core/types.ts`, `intake.ts`, `runner.ts`, `worker.ts`; `src/ui/ToolScreen.tsx`; `tests/fixtures/damage.ts`; `e2e/reparar.spec.ts`.

**Produce:**

```ts
export interface Repair {
  doc: PDFDocument
  /** Páginas que decía tener el original, si se sabe. */
  expected: number | null
  /** Páginas del resultado a las que les falta algo, desde 1. */
  incomplete: number[]
  damaged: boolean
}
export function repairPdf(file: InputFile): Promise<Repair>
```

También `openIncoming(incoming, accept, askPassword, signal, tolerant?: boolean)` y `run: Run<Record<string, never>>`. De 1 a 10 archivos. Resultado: `{archivo}_reparado.pdf`, o `reparados.zip`. Botón: «Reparar y descargar».

- [x] Escribir en `damage.ts` los daños: `startxref` equivocado o ausente, bytes desplazados, `/Length` erróneo, saltos de línea cambiados, sin catálogo y cortado al 60 %. Cada uno, con y sin objetos comprimidos cuando se pueda.
- [x] Escribir las pruebas:

```ts
expect(await textOf(await repaired(sinIndice))).toEqual(paginas) // igual para todos salvo el cortado
expect(await openPdf(file(await repaired(cortado)))).toBeDefined() // pasa la comprobación estricta
expect(cortadoRun.warnings).toContain('Se han recuperado 3 de las 6 páginas de informe.pdf.')
expect(sinUnContenido.warnings).toContain('A la página 2 de informe.pdf le falta contenido que no se ha podido recuperar.')
expect(sano.warnings).toContain('No se han encontrado daños en informe.pdf. Se ha reconstruido igualmente.')
await expect(repairPdf(cifradoYCortado)).rejects.toMatchObject({ code: 'irreparable' })
await expect(repairPdf(basura)).rejects.toMatchObject({ code: 'irreparable' })
```

- [x] Añadir el código `irreparable`: «No se ha podido recuperar ninguna página. Prueba con otra copia del archivo.»
- [x] Programar `repairPdf` en este orden:
  1. Abrir con pdf-lib y recorrer el árbol de páginas, saltando las que no se pueden leer.
  2. Si no hay catálogo o árbol, leer con `PDFParser`, reunir los objetos `/Type /Page` en su orden y crear un árbol nuevo. Sin medidas, la página usa el tamaño carta.
  3. Volver a escribir los contenidos comprimidos que solo se leen en parte. Los ilegibles y las referencias perdidas marcan la página como incompleta.
  4. Si ninguna página conserva contenido, fallar con `irreparable`.
- [x] Programar la carga tolerante: acepta el archivo si contiene `%PDF-` o un objeto `N N obj`, pide la contraseña si hace falta y deja `pageCount` vacío. Las demás herramientas siguen rechazando los dañados.
- [x] Escribir `e2e/reparar.spec.ts`: un PDF cortado que Unir rechaza se carga en Reparar, se descarga y luego se une sin errores. Pasar las pruebas y guardar.

## Tareas 4 y 5: Comprimir

### Tarea 4. Conocer las imágenes de un PDF

**Archivos:** `src/core/imageUses.ts`, `src/core/imageData.ts` y sus pruebas.

**Produce:**

```ts
/** Por cada imagen, el mayor tamaño al que se ve, en puntos. Las que no se pueden seguir no están. */
export function imageUses(doc: PDFDocument): Map<PDFRef, { width: number; height: number }>
export type SourceImage =
  | { kind: 'jpeg'; width: number; height: number; bytes: Uint8Array }
  | { kind: 'pixels'; width: number; height: number; rgba: Uint8ClampedArray }
/** null si la imagen no se debe tocar. */
export function readImage(stream: PDFRawStream): SourceImage | null
```

- [x] Escribir las pruebas de `imageUses`:

```ts
expect(usoDe(logo)).toEqual({ width: 300, height: 150 }) // a 60 × 30 en una página y a 300 × 150 en otra
expect(usoDe(girada90)).toEqual({ width: 200, height: 100 }) // medida con la matriz, no con la caja
expect(usoDe(dentroDeFormulario)).toEqual({ width: 50, height: 50 }) // Form con su propia Matrix
expect(uses.has(sinUsar)).toBe(false)
expect(usoDe(trasTextoConParentesis)).toEqual({ width: 80, height: 40 }) // «(\) Q /Im0 Do)» es texto
```

- [x] Programar `imageUses` leyendo el contenido de cada página: operadores `q`, `Q`, `cm` y `Do`, con los formularios anidados. Los textos, las cadenas hexadecimales y las imágenes en línea se saltan enteros.
- [x] Escribir las pruebas de `readImage`: RGB, gris, paleta y RGB con predictor PNG dan los píxeles esperados; un JPG devuelve sus bytes sin EXIF ni perfil de color.
- [x] Programar `readImage`. Devuelve `null` con CMYK, JPEG 2000, JBIG2, CCITT, máscaras de un color, más o menos de 8 bits por canal, `Decode`, `Mask` por color o `SMask` con `Matte`.
- [x] Pasar las pruebas y guardar.

### Tarea 5. Comprimir PDF

**Archivos:** `src/core/compress.ts`, `src/core/jpegCodec.ts`; `src/core/removePages.ts` (exportar `dropUnreachable`); `src/tools/comprimir-pdf/`; `src/ui/ResultPanel.tsx`; `tests/fixtures/codec.ts`; `e2e/comprimir.spec.ts`.

**Usa:** `imageUses`, `readImage`. **Produce:**

```ts
export type Level = 'baja' | 'recomendada' | 'extrema'
export type JpegCodec = (image: SourceImage, width: number, height: number, quality: number) => Promise<Uint8Array>
export function compressPdf(doc: PDFDocument, level: Level, codec: JpegCodec, progress: RunContext['progress']): Promise<{ skipped: number }>
```

`run: Run<{ level: Level }>`, con «Recomendada» al empezar. De 1 a 20 archivos. Resultado: `{archivo}_comprimido.pdf`, o `comprimidos.zip`. Botón: «Comprimir y descargar».

- [ ] Escribir primero `e2e/comprimir.spec.ts` con un JPG de muestra y pasarlo en WebKit en GitHub. Si `OffscreenCanvas` falla ahí, la herramienta usa `runsIn: 'page'` y un lienzo normal.
- [ ] Escribir las pruebas, con un códec de `@napi-rs/canvas` en `codec.ts`:

```ts
expect(tamanoDeImagen(out)).toEqual([1240, 1754]) // A4 a 300 ppp, nivel recomendada
expect(tamanoDeImagen(aBajaResolucion)).toEqual([400, 300]) // nunca se amplía
expect(await textOf(out)).toEqual(await textOf(original))
expect(difference(await pixelsOf(cmyk), await pixelsOf(cmykComprimido))).toBeLessThan(0.01)
expect(difference(await pixelsOf(transparente), await pixelsOf(transparenteComprimido))).toBeLessThan(0.02)
expect(result.notes).toEqual(['informe.pdf: de 2,2 MB a 376,8 kB, un 83 % menos.']) // con las cifras de la muestra
expect(soloTexto.files).toEqual([])
expect(soloTexto.warnings).toContain('No se ha podido reducir informe.pdf. Conserva tu original.')
```

- [ ] Programar `compressPdf` con los tres niveles de la tabla del resumen. De una en una:
  1. Calcular la resolución real con `imageUses` y reducir solo si supera la del nivel.
  2. Guardar en JPG y sustituir la imagen únicamente si ocupa menos del 90 % de lo que ocupaba.
  3. Conservar `SMask` y el espacio de color de los JPG. Los píxeles que venían en gris o en paleta pasan a `DeviceRGB`.
- [ ] Comprimir también los contenidos sin comprimir y borrar los objetos a los que no se llega.
- [ ] Si el resultado no baja del 98 % del original, no se entrega. Con varios archivos, el ZIP incluye ese original intacto y un aviso, para que el conjunto esté completo.
- [ ] Si una imagen no cabe en memoria, dejarla como está y avisar: «Alguna imagen de {archivo} no se ha podido reducir.»
- [ ] Añadir al e2e los tres niveles, cancelar a mitad y un PDF solo de texto. Pasar las pruebas y guardar.

## Tareas 6 a 8: escribir y recortar sobre las páginas

Las tres trabajan con un solo archivo, porque se ajustan viendo sus páginas.

### Tarea 6. Números de página

**Archivos:** `src/core/frame.ts`, `src/core/letters.ts` y sus pruebas; `src/ui/PositionPicker.tsx`, `ColorField.tsx`, `PageGrid.tsx`; `src/tools/numeros-de-pagina/`, con `layout.ts` y `layout.test.ts`; `e2e/numeros.spec.ts`.

**Produce:**

```ts
// frame.ts: origen abajo a la izquierda de lo que se ve
export function frameOf(page: PDFPage): { width: number; height: number; matrix: [number, number, number, number, number, number] }
export function stamp(page: PDFPage, layer: 'encima' | 'debajo', draw: (page: PDFPage) => void): void
// letters.ts
export type Letter = 'helvetica' | 'times' | 'courier'
export function missingLetters(text: string): string[] // caracteres fuera de WinAnsi
// layout.ts
export interface NumberOptions {
  position: `${'arriba' | 'abajo'}-${'izquierda' | 'centro' | 'derecha'}`
  margin: 14 | 28 | 42; first: number; pages: number[]; pagesError?: string
  cover: boolean; facing: boolean; text: string; letter: Letter; size: number; color: string
}
export function numbersFor(o: NumberOptions, sizes: [number, number][]): { page: number; text: string; x: number; y: number; anchor: 'start' | 'middle' | 'end' }[]
// PageGrid.tsx
export function PreviewGrid(props: { file: InputFile; overlay(page: number, size: [number, number]): ComponentChildren }): JSX.Element
```

Resultado: `{archivo}_numerado.pdf`. Botón: «Numerar y descargar». Al empezar: abajo en el centro, margen 28, primer número 1, todas las páginas, texto `{n}`, Helvetica de 11 puntos y color `#17212b`.

**Reglas de numeración:**

- `{n}` empieza en `first` y sube de uno en uno por las páginas elegidas. `{p}` es el último número que se escribe.
- Con «La primera página es la portada», la página 1 no lleva número y la siguiente lleva `first`.
- Con «Doble cara», las páginas pares usan el lado contrario. El centro no cambia.

* [ ] Escribir las pruebas de `numbersFor`:

```ts
expect(textos({ text: 'Página {n} de {p}', pages: [1, 2, 3] })).toEqual(['Página 1 de 3', 'Página 2 de 3', 'Página 3 de 3'])
expect(textos({ text: '{n}/{p}', cover: true, pages: [1, 2, 3] })).toEqual(['1/2', '2/2']) // en las páginas 2 y 3
expect(textos({ first: 5, pages: [3, 4] })).toEqual(['5', '6'])
expect(anclas({ facing: true, position: 'abajo-derecha', pages: [1, 2] })).toEqual(['end', 'start'])
expect(numbersFor({ ...base, margin: 28 }, [[595, 842]])[0]).toMatchObject({ x: 297.5, y: 28, anchor: 'middle' })
```

- [ ] Escribir las pruebas del proceso, con `placeOf(bytes, página, texto)`, que da la posición visible con PDF.js:

```ts
for (const rotate of [0, 90, 180, 270]) expect(await placeOf(numerado(rotate), 1, '1')).toEqual(esperada) // derecho y en la misma esquina visible
expect(await placeOf(conRecorteDesplazado, 1, '1')).toEqual(esperadaDentroDelRecorte)
expect(await placeOf(conMatrizSinCerrar, 1, '1')).toEqual(esperada) // la página dejaba el dibujo escalado
expect(validate({ ...base, text: 'Ω {n}' }, files)).toBe('La letra no tiene este carácter: Ω.')
expect(validate({ ...base, text: 'Hola' }, files)).toBe('Incluye {n} en el texto, que es donde va el número.')
expect(validate({ ...base, cover: true, pages: [1] }, files)).toBe('No queda ninguna página que numerar.')
```

- [ ] Programar `frameOf` con el giro y la parte común de `CropBox` y `MediaBox`, y `stamp` entre `q` y `Q`. «Debajo» pone el dibujo como primer contenido de la página.
- [ ] Programar `letters.ts` con las tres letras estándar de los PDF. El texto se normaliza a NFC, para que las tildes de Mac funcionen.
- [ ] Programar las opciones: tamaño de 6 a 72, primer número de 0 a 99 999, texto de hasta 100 caracteres con los atajos «Solo número», «Página {n}» y «Página {n} de {p}». `PreviewGrid` dibuja con SVG lo que devuelve `numbersFor`.
- [ ] Escribir `e2e/numeros.spec.ts`: cambiar la posición con teclado y ver la muestra, portada con doble cara, texto propio y descarga. Pasar las pruebas y guardar.

### Tarea 7. Marca de agua

**Archivos:** `src/tools/marca-de-agua/`, con `layout.ts` y `layout.test.ts`; `src/core/intake.ts` (exportar `measureImage`); `e2e/marca-de-agua.spec.ts`.

**Usa:** `frameOf`, `stamp`, `missingLetters`, `PreviewGrid`, `plainImage`, `upright`. **Produce:**

```ts
export interface WatermarkOptions {
  kind: 'texto' | 'imagen'
  text: string; letter: Letter; size: number; color: string
  image: InputFile | null; width: number // ancho de la imagen, de 5 a 100 % de la página
  position: `${'arriba' | 'centro' | 'abajo'}-${'izquierda' | 'centro' | 'derecha'}`; mosaic: boolean
  opacity: 1 | 0.75 | 0.5 | 0.25; turn: 0 | 45 | 90 | 180 | 270
  pages: number[]; pagesError?: string; layer: 'encima' | 'debajo'
}
/** Centros de cada copia en la página que se ve. */
export function placeMarks(page: [number, number], mark: [number, number], o: Pick<WatermarkOptions, 'position' | 'mosaic' | 'turn'>): [number, number][]
```

Resultado: `{archivo}_marca.pdf`. Botón: «Poner la marca y descargar». Al empezar: texto `BORRADOR` en Helvetica de 60 puntos y `#4d5b63`, centrado, a 45°, al 25 % y encima, en todas las páginas.

- [ ] Escribir las pruebas:

```ts
expect(placeMarks([600, 800], [200, 100], { position: 'centro-centro', mosaic: false, turn: 45 })).toEqual([[300, 400]])
expect(placeMarks([600, 800], [200, 100], { position: 'arriba-izquierda', mosaic: false, turn: 0 })).toEqual([[128, 722]]) // margen 28
expect(placeMarks([600, 800], [200, 100], { position: 'arriba-izquierda', mosaic: false, turn: 90 })).toEqual([[78, 672]])
expect(cubreLasCuatroEsquinas(placeMarks([600, 800], [200, 100], mosaico))).toBe(true)
expect((await textOf(out))[1]).toBe('Página 2') // fuera del rango no hay marca
expect(colorAt(await pixelsOf(debajo), ...tapado)).toBe('gris') // el contenido queda por delante
expect(vecesIncrustada(conImagen)).toBe(1) // una sola copia para todas las páginas
expect(validate(sinTexto, files)).toBe('Escribe el texto de la marca.')
expect(validate(sinImagen, files)).toBe('Elige una imagen JPG o PNG.')
```

- [ ] Programar `placeMarks` con la caja de la marca ya girada. El mosaico deja 60 puntos entre cajas y parte del centro. El giro es contrario a las agujas del reloj.
- [ ] Programar `run`: transparencia con `opacity`, imagen enderezada con `plainImage` y `upright`, y PNG con su propia transparencia.
- [ ] Con «Debajo», mostrar: «En páginas escaneadas o con fondo, la marca puede quedar tapada.»
- [ ] Escribir `e2e/marca-de-agua.spec.ts`: texto, foto de móvil girada, mosaico, imagen rota (mensaje `no-valido`) y rango. Pasar las pruebas y guardar.

### Tarea 8. Recortar PDF

**Archivos:** `src/ui/CropArea.tsx`; `src/tools/recortar-pdf/`; `e2e/recortar.spec.ts`.

**Usa:** `frameOf`. **Produce:**

```ts
export interface CropOptions {
  scope: 'todas' | 'una'; page: number
  /** Lo que se quita por cada lado, de 0 a 1 de la página que se ve. */
  cut: { left: number; top: number; right: number; bottom: number }
}
export function CropArea(props: { file: InputFile; page: number; cut: CropOptions['cut']; onChange(cut: CropOptions['cut']): void }): JSX.Element
```

Resultado: `{archivo}_recortado.pdf`. Botón: «Recortar y descargar». Con «todas» y páginas de distinto tamaño, se quita la misma proporción en cada una.

- [ ] Escribir las pruebas:

```ts
for (const rotate of [0, 90, 180, 270]) expect(await textoVisibleTrasRecortar(rotate, mitadDeArriba)).toBe('Página 1') // siempre el lado que se ve
expect(await visibleSizes(todas)).toEqual([[300, 200], [200, 150]]) // de 300 × 400 y 200 × 300, sin la mitad de abajo
expect(await visibleSizes(una)).toEqual([[300, 400], [300, 200]]) // solo la página 2
expect(await visibleSizes(yaRecortado)).toEqual([[100, 100]]) // de 200 × 200 visibles; no reaparece lo oculto
expect(result.warnings).toContain('Lo recortado deja de verse, pero sigue dentro del archivo.')
expect(validate(sinCortes, files)).toBe('Marca la parte de la página que quieres conservar.')
```

- [ ] Programar `run` con `frameOf` y `setCropBox`.
- [ ] Escribir `e2e/recortar.spec.ts`: dibujar el área con ratón y con el dedo, moverla, cambiarla desde una esquina con las flechas, escribir los márgenes en milímetros, pasar de página y «Restablecer».
- [ ] Programar `CropArea`: tiradores de 44 px en las esquinas, flechas que mueven un 1 % y cuatro cajas en milímetros como alternativa a arrastrar. El área no puede medir menos del 5 % por lado. En el móvil queda un margen libre junto a la página para poder desplazarse.
- [ ] Mostrar siempre en los ajustes: «Recortar oculta lo de fuera, no lo borra. No sirve para tapar datos privados.» Pasar las pruebas y guardar.

## Tarea 9: revisión final y publicación

**Archivos:** `README.md`, `e2e/portada.spec.ts`, `e2e/cadena.spec.ts`.

- [ ] `portada.spec.ts`: los grupos son Ordenar, Optimizar, Convertir, Editar y Seguridad, y hay 14 herramientas.
- [ ] `cadena.spec.ts`: numerar, poner marca, comprimir y proteger el mismo PDF con «Seguir con otra herramienta». El resultado se abre con su contraseña y conserva el texto.
- [ ] Comprobar que `e2e/tools.ts` incluye las 14 y que pasan privacidad, accesibilidad, 390 px y botón a la vista.
- [ ] Actualizar el `README.md` con las siete herramientas y sus límites.
- [ ] Pasar todas las pruebas en los cinco navegadores configurados.
- [ ] Un auditor nuevo revisa el conjunto, además de las auditorías por tarea.
- [ ] Abrir el pull request hacia `main` y esperar el visto bueno de Himar. Fusionarlo publica la web.
- [ ] Himar prueba en su ordenador y en su móvil: comprimir archivos reales con los tres niveles, y proteger y desbloquear en el iPhone o Android que use.

## Lo que queda para después

- **Entrega 3:** Editar, Firmar, Formularios y Censurar.
- **Entrega 4:** Escanear, OCR, Comparar y PDF a Markdown.
- **Correcciones de la entrega 1:** si la prueba completa de Himar encuentra fallos, se arreglan aparte y tienen prioridad sobre este plan.
