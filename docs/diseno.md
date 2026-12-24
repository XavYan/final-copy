# Diseño de la web de herramientas PDF

Dec 22, 2026 · Himar

Final Copy es una web que reúne 22 herramientas para trabajar con PDF, funciona entera en el navegador y se publica en GitHub Pages. La usarán Himar y algún compañero de trabajo, desde el ordenador y desde el móvil.

## Objetivos

- Hacer las tareas habituales con PDF sin subir los documentos a ningún servidor.
- Usar cualquier herramienta con el mismo recorrido: elegir, cargar, ajustar y descargar.
- Funcionar igual de bien en un móvil de 390 px de ancho que en un ordenador.
- No tener costes de servidor ni licencias de pago.

## Fuera de la primera versión

- Word, PowerPoint y Excel, tanto a PDF como desde PDF.
- HTML a PDF, PDF/A, Resumir con IA y Traducir.
- Cuentas de usuario, historial, Google Drive, Dropbox y flujos de trabajo guardados.
- Firma con certificado digital y petición de firmas a otras personas.

## Lo que no puede pasar

- Que un documento salga del dispositivo.
- Que un texto censurado se pueda recuperar del archivo descargado.
- Que una herramienta falle sin decir qué ha pasado, o entregue un PDF dañado como si estuviera bien.

## Alternativas consideradas

Himar eligió una web propia con librerías libres y un catálogo como forma de uso.

| Decisión | Opción | A favor | En contra | Resultado |
| --- | --- | --- | --- | --- |
| Construcción | Web propia con librerías libres | Interfaz a medida, sin obligaciones de licencia AGPL | Hay que desarrollar las 22 | Elegida |
| Construcción | Web propia con [MuPDF](https://www.npmjs.com/package/mupdf) | Un solo motor más completo | Licencia AGPL o de pago | Descartada |
| Construcción | Adaptar [BentoPDF](https://github.com/alam00000/bentopdf) | Más de 100 herramientas hechas | Diseño y código ajenos, AGPL | Descartada |
| Forma de uso | Catálogo de herramientas | Sirve para uno o varios archivos y para el móvil | Cambiar de herramienta pasa por la portada | Elegida |
| Forma de uso | Documento abierto | Encadena cambios y permite deshacer | Encajan peor Unir, Comparar y Escanear | Descartada |
| Forma de uso | Menú lateral fijo | Cambio de herramienta con un clic | Resta sitio al documento | Descartada |

## Cómo se usa

Todas las herramientas siguen los mismos cuatro pasos. El aspecto de partida es la opción A de las [maquetas](https://claude.ai/artifact/SuuQqyWV3QfL5sUDcC8jYV).

1. **Portada.** Muestra las 22 herramientas en cinco grupos y un buscador que filtra al escribir y no distingue acentos.
2. **Carga.** Se eligen los archivos con un botón o se arrastran. La web comprueba el tipo y pide la contraseña si el PDF está protegido.
3. **Ajustes.** Se ven las páginas y las opciones de la herramienta. El botón final dice lo que hará, por ejemplo «Numerar y descargar».
4. **Resultado.** El archivo se descarga y la pantalla ofrece descargarlo otra vez, empezar de nuevo o seguir con otra herramienta sin volver a cargarlo.

### En el móvil

- La portada pasa a dos columnas, y las opciones quedan debajo de las páginas.
- El botón principal permanece fijo abajo.
- Los controles miden al menos 44 px. Todo lo que se hace arrastrando se puede hacer también con botones.
- Las páginas se dibujan según se llega a ellas, para no agotar la memoria.

### Accesibilidad

La web se puede manejar con teclado, tiene contraste suficiente (4,5:1 en el texto) y anuncia el progreso y los errores a los lectores de pantalla.

## Las 22 herramientas

Se construyen en cuatro entregas, y la web se puede publicar y usar al terminar cada una.

| Entrega | Herramienta | Qué permite | Límite |
| --- | --- | --- | --- |
| 1 | Unir PDF | Juntar varios PDF, reordenarlos y ordenarlos por nombre |  |
| 1 | Dividir PDF | Por rangos, cada N páginas, páginas sueltas o tamaño máximo; varios archivos salen en un ZIP | Sin división inteligente ni compresión al dividir. Una página mayor que el tamaño máximo sale sola, con aviso |
| 1 | Eliminar páginas | Marcar páginas en las miniaturas o escribir `1,5-8` | No deja borrar todas |
| 1 | Ordenar páginas | Mover, añadir y quitar páginas de uno o varios PDF, y restablecer |  |
| 1 | Rotar PDF | Girar todas, solo las verticales, solo las horizontales o una a una |  |
| 1 | JPG a PDF | Imágenes JPG o PNG, con orientación, tamaño, margen y opción de unirlas |  |
| 1 | PDF a JPG | Cada página como imagen, o extraer las imágenes incrustadas; calidad normal o alta |  |
| 2 | Números de página | Posición, margen, primer número, rango, portada, doble cara, texto con `{n}` y `{p}`, fuente, tamaño y color | Tres fuentes incluidas; sin las variables de rango {r} y {rf} |
| 2 | Marca de agua | Texto o imagen, posición o mosaico, transparencia, giro, rango y capa |  |
| 2 | Recortar PDF | Dibujar el área y aplicarla a una página o a todas | Oculta lo de fuera, no lo borra; la pantalla lo avisa |
| 2 | Comprimir PDF | Tres niveles; reduce las imágenes y mantiene el texto | Si no logra reducirlo, lo dice y conserva el original |
| 2 | Proteger PDF | Contraseña de apertura y restricciones de impresión, copia y edición | Algunos lectores ignoran las restricciones |
| 2 | Desbloquear PDF | Quitar contraseña y restricciones | Hay que conocer la contraseña de apertura |
| 2 | Reparar PDF | Reconstruir la estructura de un PDF dañado | Sin garantías si el daño es grave |
| 3 | Editar PDF | Añadir texto, imágenes, formas, subrayados y dibujo; mover, cambiar de capa y borrar lo añadido | No modifica el texto existente |
| 3 | Firmar PDF | Firma escrita, dibujada o en imagen, con iniciales, nombre, fecha y texto | Solo firma quien usa la web, sin certificado |
| 3 | Formularios | Rellenar campos existentes y crear texto, casillas, opciones y listas | No detecta huecos que no sean campos |
| 3 | Censurar PDF | Marcar zonas o páginas, y buscar texto, correos, teléfonos y tarjetas | Las páginas afectadas pasan a ser imagen; hay que revisar lo detectado |
| 4 | Escanear | Hacer fotos con la cámara del dispositivo, ordenarlas, girarlas y crear un PDF | No envía fotos del móvil al ordenador ni corrige la perspectiva |
| 4 | OCR PDF | Añadir texto seleccionable a un escaneado | Sin modo avanzado; lento en documentos largos |
| 4 | Comparar PDF | Ver los cambios de texto o superponer las páginas de dos versiones | La vista de texto necesita texto seleccionable |
| 4 | PDF a Markdown | Extraer encabezados, listas, tablas, enlaces e imágenes; con imágenes, sale un ZIP | Aproximado en tablas y diseños complejos |

## Cómo está hecha por dentro

Cada herramienta es un módulo independiente con la misma forma: datos para el catálogo, archivos que acepta, opciones y una función que recibe archivos y devuelve archivos. Así se puede añadir, probar o arreglar una sin tocar las demás.

- **Interfaz común:** catálogo, carga de archivos, miniaturas, progreso, errores y resultado.
- **Procesamiento:** ocurre fuera de la interfaz siempre que el navegador lo permita, para que la pantalla no se bloquee y se pueda cancelar.
- **Carga bajo demanda:** cada librería se descarga la primera vez que hace falta. La portada no espera al OCR.
- **Direcciones:** cada herramienta tiene un enlace propio con `#`, que GitHub Pages sirve sin configuración extra.

### Librerías

Todas permiten su uso gratuito sin obligar a publicar el código. Las versiones se consultaron en npm el 22 de diciembre de 2026. qpdf-wasm, prevista al principio, se descartó el 23 de diciembre: no reparaba los PDF dañados de muestra.

| Librería | Para qué | Licencia |
| --- | --- | --- |
| [@cantoo/pdf-lib](https://registry.npmjs.org/@cantoo%2fpdf-lib) 2.11.1 | Crear, modificar, proteger, desbloquear y reparar PDF; es una versión mantenida de pdf-lib, cuya última publicación es de 2021 | MIT |
| [pdfjs-dist](https://registry.npmjs.org/pdfjs-dist) 6.5.438 | Mostrar páginas y leer su texto | Apache 2.0 |
| [tesseract.js](https://registry.npmjs.org/tesseract.js) 7.0.0 | OCR | Apache 2.0 |
| [client-zip](https://registry.npmjs.org/client-zip) 2.6.0 | Descargar varios archivos en un ZIP | MIT |
| [diff](https://registry.npmjs.org/diff) 9.0.0 | Comparar textos | BSD de 3 cláusulas |

La web se escribe en TypeScript con Preact y Vite. Las librerías aún no se han probado juntas: lo primero de cada entrega es comprobar con archivos reales las que use.

### Privacidad

- Los documentos solo están en la memoria de la pestaña y desaparecen al cerrarla.
- Librerías, fuentes e idiomas del OCR se sirven desde la propia web, sin terceros ni analítica.
- Una política de seguridad del navegador bloquea las conexiones a otros sitios.

### Errores

- Archivo no válido, contraseña incorrecta, PDF dañado o falta de memoria: cada caso tiene un mensaje con lo que se puede hacer.
- Por encima de 100 MB, la web avisa de que puede ir lenta o fallar, sobre todo en el móvil, pero deja continuar.
- El archivo original nunca se modifica.

### Pruebas

- Cada herramienta se prueba con PDF de ejemplo: normal, escaneado, protegido, dañado y con páginas de distintos tamaños.
- En Censurar se comprueba que el texto tapado no aparece en el archivo final.
- El recorrido completo se prueba en tamaño de ordenador y de móvil, con los motores de Chrome, Firefox y Safari.

### Publicación

El código vive en un repositorio público de GitHub. Con cada cambio aprobado se pasan las pruebas y, si van bien, se publica la web. Cualquiera con el enlace puede abrirla, pero no hay documentos en ella.

## Propuestas de Claude por revisar

Himar eligió el nombre Final Copy y la abreviatura FC. Lo demás son propuestas que puede cambiar.

- **Nombre:** Final Copy, con un repositorio llamado `final-copy` y la dirección xavyan.github.io/final-copy. La abreviatura FC se usa en el icono y el logo. No se usa la marca ni el diseño de iLovePDF.
- **Aspecto:** verde petróleo, amarillo de rotulador para lo seleccionado y letra Hanken Grotesk, como en las maquetas. Solo tema claro.
- **Idioma:** interfaz solo en español.
- **Idiomas del OCR:** español, inglés, catalán, gallego, euskera, francés, alemán, italiano y portugués. Cada uno se descarga al usarlo.
- **Orden de las entregas:** primero las herramientas de páginas, que son la base de las demás.
- **Navegadores:** versiones recientes de Chrome, Edge, Firefox y Safari, también en Android y iPhone.
- **Repositorio público:** GitHub Pages lo exige en las cuentas gratuitas.

Quedan en manos de quien la construya los nombres internos, la organización de los archivos y los detalles visuales que no están en las maquetas.
