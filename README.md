# Final Copy

Herramientas para trabajar con PDF en el navegador. Los archivos no salen del dispositivo: no hay servidor, ni cuentas, ni nada guardado.

Dirección: https://xavyan.github.io/final-copy/

## Qué hace

| Herramienta | Qué permite |
| --- | --- |
| Unir PDF | Juntar varios PDF en el orden que se quiera |
| Dividir PDF | Por rangos, cada varias páginas, páginas sueltas o tamaño máximo |
| Eliminar páginas | Marcarlas en las miniaturas o escribir `1,5-8` |
| Ordenar páginas | Mover, quitar y añadir páginas de uno o varios PDF |
| JPG a PDF | Imágenes JPG o PNG, con tamaño, orientación y margen |
| PDF a JPG | Cada página como imagen, o solo las imágenes que contiene |
| Rotar PDF | Todas las páginas, solo las verticales u horizontales, o una a una |
| Números de página | Posición, primer número, texto propio, portada y doble cara |
| Marca de agua | Texto o imagen, en un sitio o en mosaico, con transparencia y giro |
| Recortar PDF | Dibujar el área o escribir los márgenes, para una página o para todas |
| Comprimir PDF | Tres niveles que reducen las imágenes y mantienen el texto |
| Reparar PDF | Recuperar las páginas de un PDF dañado |
| Proteger PDF | Contraseña de apertura, y restricciones de impresión, copia y edición |
| Desbloquear PDF | Quitar la contraseña y las restricciones |

Conviene saber:

- **Desbloquear** pide la contraseña de apertura, si la hay. No la adivina.
- **Proteger** cifra con AES de 256 bits. Las restricciones dependen de que el lector las respete, y sin contraseña de apertura cualquiera puede leer el archivo. Si se olvida la contraseña, no hay forma de recuperarla.
- **Recortar** oculta lo de fuera, no lo borra. No sirve para tapar datos privados.
- **Comprimir** solo reduce las imágenes y lo que sobra. Un PDF de texto apenas baja, y si no baja se conserva el original.
- **Reparar** recupera lo que se pueda leer y avisa de lo que falta. No todos los archivos tienen arreglo.
- **Números y Marca** usan Helvetica, Times o Courier, que solo tienen las letras de Europa occidental.
- Cualquier cambio invalida las firmas digitales del PDF.

El [diseño](docs/diseno.md) recoge las 22 herramientas previstas y los límites de cada una.

## Cómo arrancarla

Hace falta Node 22.13 o posterior.

```sh
npm ci
npm run dev      # web de desarrollo
npm test         # pruebas del procesamiento
npm run build    # comprueba los tipos y genera dist/
npx playwright install
npm run e2e      # pruebas en navegadores, sobre lo generado con build
```

Al subir cambios, GitHub pasa todas las pruebas. Los que llegan a `main` se publican si las pasan.

## Cómo está organizada

- `src/core/`: abrir, copiar, dibujar y guardar PDF e imágenes. No sabe nada de la pantalla.
- `src/ui/`: portada, pantalla común de herramienta, miniaturas y controles.
- `src/tools/`: una carpeta por herramienta.
- `tests/fixtures/`: crean los PDF y las imágenes de las pruebas.
- `e2e/`: pruebas en Chromium, Firefox y WebKit, con tamaño de ordenador y de móvil.

## Cómo añadir una herramienta

1. Añade su ficha en `src/tools/info.ts`: dirección, nombre, grupo, icono y palabras para el buscador.
2. Crea su carpeta en `src/tools/` con tres archivos:
   - `index.ts`: la definición (`ToolDef`), con los archivos que acepta, los ajustes iniciales y lo que impide continuar.
   - `Options.tsx`: sus ajustes en pantalla.
   - `run.ts`: recibe archivos y ajustes, y devuelve archivos y avisos.
3. Añádela a `src/tools/registry.ts`, en el mismo orden que en `info.ts`.
4. Si `run.ts` puede trabajar fuera de la pantalla, indica `runsIn: 'worker'`. Si necesita dibujar, `runsIn: 'page'`.
5. Prepárala en `e2e/tools.ts`: así entra en las pruebas de privacidad y accesibilidad.

`unir-pdf` es el ejemplo más sencillo. Dos reglas valen para todas: ningún archivo sale del navegador, y lo que se pierda o cambie en el resultado se avisa.

## Licencias

| Librería | Para qué | Licencia |
| --- | --- | --- |
| [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) | Crear y modificar PDF | MIT |
| [PDF.js](https://github.com/mozilla/pdf.js) | Dibujar páginas y leer su contenido | Apache 2.0 |
| [client-zip](https://github.com/Touffy/client-zip) | Crear archivos ZIP | MIT |
| [html-entities](https://github.com/mdevils/html-entities) | Ayuda a pdf-lib a leer texto | MIT |
| [Preact](https://preactjs.com) | Interfaz | MIT |
| [Hanken Grotesk](https://fonts.google.com/specimen/Hanken+Grotesk) | Letra | OFL 1.1 |

pdf-lib incluye además fflate, culori y node-html-better-parser, todas MIT. PDF.js trae sus propias letras, decodificadores de imagen y tablas de caracteres; sus licencias se publican junto a ellos en `pdfjs/`. El texto de las demás se publica en `licencias.txt`.
