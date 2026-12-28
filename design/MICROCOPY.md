# Microcopy — F04

> **Estado:** copy canónico del prototipo, listo para implementación.
> **Fecha:** 2026-12-11
> **Idioma:** español neutro.
> **Fuente:** `prototype/index.html` y `prototype/prototype.js`.

Este documento es la referencia única del texto de producto. Si el prototipo y
este documento discrepan, gana el prototipo validado y se corrige aquí en el mismo
PR.

## 1. Voz y tono

| Principio               | Qué significa                                                     |
| ----------------------- | ----------------------------------------------------------------- |
| **Claro**               | Frases cortas, verbos directos, sin jerga técnica.                |
| **Útil**                | Cada error dice qué pasó y qué hacer.                             |
| **Honesto**             | No se inventan porcentajes, tiempos ni resultados.                |
| **Cercano**             | Tuteo neutro, sin exclamaciones ni humor forzado.                 |
| **Tranquilo**           | Los errores no culpan; recuerdan que el archivo sigue disponible. |
| **Privado por defecto** | Se explica el tratamiento de la imagen sin letra pequeña.         |

Reglas rápidas:

- Preferimos «Elige» a «Seleccione»; «Tu imagen» a «El archivo subido».
- No usamos «haz clic»: el mismo texto sirve para ratón, teclado y táctil.
- No prometemos «gratis para siempre», «ilimitado» ni «instantáneo».
- No usamos «alpha» en la UI: decimos «transparencia».
- No usamos «IA» como reclamo vacío: se explica qué hace y se marca cuándo se usó.
- Los botones empiezan por verbo: «Quitar fondo», «Editar fondo», «Descargar».
- Los títulos no llevan punto final; las frases completas sí.

## 2. Glosario

| Término           | Uso                                                               |
| ----------------- | ----------------------------------------------------------------- |
| **Recorte**       | Acción de separar el sujeto del fondo.                            |
| **Sujeto**        | Persona u objeto que se conserva.                                 |
| **Fondo**         | Color, degradado, imagen o fondo IA detrás del sujeto.            |
| **Encuadre**      | Escala y posición del sujeto dentro del lienzo.                   |
| **Composición**   | Resultado visual de sujeto + fondo + encuadre.                    |
| **Transparencia** | Ausencia de fondo en PNG/WebP.                                    |
| **Metadatos**     | Datos ocultos del archivo original (cámara, GPS, etc.).           |
| **Rate limit**    | Límite temporal de recortes. En UI: «límite temporal» o «espera». |

## 3. Landing

### 3.1 Hero

| Elemento       | Copy                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Eyebrow        | Recorte con IA · sin cuenta                                                                                                       |
| H1             | Quita el fondo. **Elige el contexto.**                                                                                            |
| Lede           | Sube una foto, deja que la IA separe el sujeto y compón el fondo que necesitas. Sin registro, sin correo y sin guardar tu imagen. |
| Dropzone       | Arrastra una imagen aquí                                                                                                          |
| Dropzone sub   | o **elige un archivo** · también puedes pegar con Ctrl+V                                                                          |
| Formatos       | JPG, PNG o WebP · hasta 15 MB · hasta 20 MP                                                                                       |
| Privacidad     | **Tu imagen se procesa en memoria.** No la almacenamos ni la usamos para entrenar.                                                |
| Trust list     | Sin cuenta · Hasta 20 MP · PNG con transparencia                                                                                  |
| Visual caption | Ejemplo ilustrativo del prototipo. La fotografía final se define en F05.                                                          |

### 3.2 Secciones

| Sección          | Copy                                                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Proof strip      | **01** Sin registro · **02** Sin almacenamiento · **03** Exporta PNG o JPG                                                                      |
| Pasos eyebrow    | Tres pasos                                                                                                                                      |
| Pasos H2         | Del archivo al resultado, sin rodeos.                                                                                                           |
| Pasos intro      | La misma imagen, tres decisiones. Nada de menús que no necesitas.                                                                               |
| Paso 01          | **Sube** — Arrastra, elige o pega una imagen de hasta 15 MB. Verás una preview antes de procesar.                                               |
| Paso 02          | **Recorta** — La IA separa el sujeto y refina los bordes. Progreso por etapas, sin porcentajes inventados.                                      |
| Paso 03          | **Compón** — Color, degradado, biblioteca o una imagen propia. Ajusta el encuadre y descarga.                                                   |
| Contextos H2     | El fondo cambia. El sujeto se queda.                                                                                                            |
| Contextos aside  | Compara el resultado sobre tres fondos sin volver a procesar la imagen.                                                                         |
| Contexto 1       | **Estudio lima** — Color sólido de marca, ideal para piezas con energía.                                                                        |
| Contexto 2       | **Degradado arena** — Dos o tres stops, ángulo ajustable y resultado en vivo.                                                                   |
| Contexto 3       | **Papel editorial** — Fondos curados con licencia y atribución visibles.                                                                        |
| Privacidad H2    | Tu imagen no se queda aquí.                                                                                                                     |
| Privacidad body  | Procesamos la imagen en memoria para quitar el fondo. No la almacenamos, no la usamos para entrenar y no la enviamos a terceros sin tu permiso. |
| Privacidad link  | Leer el aviso de privacidad                                                                                                                     |
| Privacidad facts | Sin cuenta ni correo · Sin tracking invasivo · Sin retención por defecto                                                                        |

### 3.3 FAQ

| Pregunta                                 | Respuesta                                                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| ¿Qué formatos acepta?                    | JPG, PNG y WebP de hasta 15 MB y 20 MP. Si tu archivo es SVG, GIF animado o HEIC, conviértelo antes de subirlo.           |
| ¿Necesito crear una cuenta?              | No. Cutly no pide registro, correo ni datos personales para recortar y descargar una imagen.                              |
| ¿Qué pasa con mi imagen?                 | Se procesa en memoria y se descarta al terminar. El original permanece en tu navegador para la composición y la descarga. |
| ¿Puedo usar el resultado comercialmente? | Sí, el resultado es tuyo. Los fondos de la biblioteca incluyen su licencia y atribución; revísalas antes de publicar.     |

### 3.4 Cierre y footer

| Elemento    | Copy                                              |
| ----------- | ------------------------------------------------- |
| Eyebrow     | Listo cuando tú                                   |
| H2          | Una imagen. Un recorte. El fondo que elijas.      |
| CTA         | Subir imagen                                      |
| Nota        | JPG, PNG o WebP · hasta 15 MB · sin cuenta        |
| Footer lema | Recorta con IA. Compón con intención.             |
| Footer meta | Prototipo F04 · 2026 · Hecho para recortar mejor. |

## 4. Errores de archivo

| Caso                      | Título                        | Texto                                                                          | Acción      |
| ------------------------- | ----------------------------- | ------------------------------------------------------------------------------ | ----------- |
| Formato / lectura         | No podemos leer este archivo. | Prueba con JPG, PNG o WebP. Si el archivo está dañado, usa otra copia.         | Elegir otro |
| Peso                      | Esta imagen supera los 15 MB. | Prueba con una versión más liviana. También puedes reducirla antes de subirla. | Elegir otro |
| Archivo dañado / apertura | No pudimos abrir la imagen.   | Comprueba que el archivo no esté dañado y que sea JPG, PNG o WebP.             | Elegir otro |
| Fondo propio inválido     | No podemos usar este archivo. | Prueba con JPG, PNG o WebP de hasta 15 MB.                                     | Elegir otro |

Regla: el mensaje nunca dice solo «Error». Siempre hay una salida.

## 5. Workspace

### 5.1 Estado «Lista»

| Elemento   | Copy                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------- |
| Estado     | Lista para recortar                                                                      |
| Eyebrow    | Paso 01 de 02                                                                            |
| Título     | Tu imagen está lista                                                                     |
| Cuerpo     | Revisa la preview y quita el fondo. Después podrás elegir color, degradado o una imagen. |
| Archivo    | retrato-estudio.jpg · 2048 × 2560 px · 3,4 MB · JPG                                      |
| Cambiar    | Cambiar                                                                                  |
| Primaria   | Quitar fondo                                                                             |
| Secundaria | Elegir otra imagen                                                                       |
| Nota       | Se procesa en memoria. No se almacena.                                                   |

### 5.2 Validando

| Elemento | Copy                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------- |
| Estado   | Comprobando imagen                                                                                 |
| Eyebrow  | Comprobando                                                                                        |
| Título   | Validando el archivo                                                                               |
| Cuerpo   | Formato, peso, dimensiones y orientación. No se sube nada todavía.                                 |
| Overlay  | Comprobando la imagen — Leemos el formato, el tamaño y las dimensiones. Tarda menos de un segundo. |

### 5.3 Procesando

| Elemento       | Copy                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado         | Quitando el fondo                                                                                                                                 |
| Eyebrow        | Paso 01 de 02                                                                                                                                     |
| Título         | Quitando el fondo (simulado)                                                                                                                      |
| Cuerpo         | Trabajamos sobre la copia normalizada. El recorte del sujeto sigue siendo una máscara simulada; el avance se muestra por etapas, sin porcentajes. |
| Overlay        | Quitando el fondo — La IA está separando el sujeto. Puedes cancelar y conservar tu imagen.                                                        |
| Etapas         | Comprobando imagen · Subiendo la copia · Quitando el fondo · Refinando bordes · Listo                                                             |
| Anuncio        | Etapa n de 5: <etapa>. Puedes cancelar y conservar la imagen.                                                                                     |
| Cancelar       | Cancelar y conservar la imagen                                                                                                                    |
| Toast cancelar | Procesamiento cancelado. Tu imagen sigue aquí.                                                                                                    |
| Nota           | Puedes cambiar de pestaña; el estado se mantiene al volver.                                                                                       |
| Proceso largo  | Está tardando un poco más de lo habitual. Seguimos trabajando; puedes esperar o cancelar.                                                         |

Sin porcentajes ni barra de progreso en el procesamiento: solo las 5 etapas y su
etapa actual (`aria-current="step"`).

### 5.4 Resultado

| Elemento      | Copy                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| Estado        | Resultado listo                                                                                                     |
| Eyebrow       | Paso 02 de 02                                                                                                       |
| Título        | Fondo eliminado                                                                                                     |
| Cuerpo        | Elige un fondo o descarga el PNG con transparencia. Puedes seguir ajustando después.                                |
| Primaria      | Editar fondo                                                                                                        |
| Secundaria    | Comparar antes / después                                                                                            |
| Terciaria     | Descargar PNG                                                                                                       |
| Hechos        | Transparencia limpia, sin fondo residual · 2048 × 2560 px · listo para exportar · Sin metadatos en el archivo final |
| Caption stage | Retrato de ejemplo · 2048 × 2560 px                                                                                 |
| Badge         | Listo                                                                                                               |

### 5.5 Editor

| Elemento          | Copy                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Estado            | Editando el fondo                                                                         |
| Eyebrow panel     | Fondo                                                                                     |
| Tabs              | Color · Degradado · Fondos · Subir · IA (Beta)                                            |
| Colores legend    | Colores de estudio                                                                        |
| Swatches          | Sin fondo · Lima · Arena · Salvia · Tinta · Melocotón · Cielo                             |
| Personalizado     | Color personalizado                                                                       |
| Hint hex          | Hex de 6 dígitos. El cambio se aplica en vivo.                                            |
| Degradados        | Atardecer · Salvia suave · Dusk · Papel                                                   |
| Hint degradados   | El prototipo muestra presets. En F10 se editan stops y ángulo.                            |
| Biblioteca legend | Fondos curados                                                                            |
| Biblioteca items  | Papel · Lienzo · Grano · Cuadrícula — CC0 · Cutly                                         |
| Hint biblioteca   | Licencia y atribución visibles en cada fondo. Imágenes de demostración.                   |
| Subir             | Subir una imagen de fondo — JPG, PNG o WebP · hasta 15 MB                                 |
| Hint subir        | El fondo se queda en tu navegador. No se sube al servidor.                                |
| IA label          | Describe el fondo                                                                         |
| IA placeholder    | Estudio minimalista con luz cálida y sombras suaves                                       |
| IA hint           | Sin personas reales, marcas ni contenido dañino.                                          |
| IA presets        | Estudio cálido · Papel arena · Dusk                                                       |
| IA primaria       | Generar fondo                                                                             |
| IA nota           | Función experimental. El fondo generado se marca como IA y no bloquea el flujo principal. |
| Encuadre          | Ajustar encuadre · Restablecer                                                            |
| Sliders           | Tamaño · Horizontal · Vertical                                                            |
| Botones encuadre  | Centrar · Ajustar · Cubrir                                                                |
| Historial         | Deshacer · Rehacer                                                                        |
| Estado IA         | Fondo generado por IA                                                                     |

### 5.6 Comparación

| Elemento      | Copy                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Estado        | Comparando antes / después                                                                                                              |
| Eyebrow       | Comparación                                                                                                                             |
| Título        | Antes / Después (simulado)                                                                                                              |
| Cuerpo        | Arrastra el tirador o usa las flechas del teclado. El «después» todavía no es un recorte real; la comparación no altera la composición. |
| Etiqueta      | Posición del tirador                                                                                                                    |
| Valor         | 50 % (en `<output>` y `aria-valuetext`; 0 %–100 %)                                                                                      |
| Ayuda         | Usa las flechas izquierda y derecha para mover el tirador; Inicio y Fin lo llevan a los extremos.                                       |
| Leyenda       | Antes · Después (simulado)                                                                                                              |
| Transparencia | Ver transparencia / Ver fondo (vista local, `aria-pressed`; binario)                                                                    |
| Primaria      | Volver al editor                                                                                                                        |
| Secundaria    | Descargar PNG                                                                                                                           |
| Caption       | Ver antes / después                                                                                                                     |

### 5.7 Exportación

| Elemento       | Copy                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------- |
| Eyebrow        | Exportar                                                                                 |
| Título         | Descargar imagen                                                                         |
| Formato legend | Formato                                                                                  |
| PNG            | PNG · Transparencia · Recomendado                                                        |
| JPG            | JPG · Con fondo · Más ligero                                                             |
| WebP           | WebP · Transparencia opcional · Experimental                                             |
| Tamaño legend  | Tamaño                                                                                   |
| Tamaños        | Original · 2048 px · Alta (16 MP)                                                        |
| Calidad        | Calidad 90%                                                                              |
| Resumen        | Dimensiones · Peso estimado · Transparencia                                              |
| Hint           | Se eliminan los metadatos del original. El nombre del archivo se genera de forma segura. |
| Progreso       | Preparando la descarga… — Componiendo la imagen en tu navegador. No se sube nada.        |
| Acciones       | Cancelar · Descargar                                                                     |

Regla: no se muestra «4096 px»; la opción real es «Alta (16 MP)» para respetar el
límite técnico.

### 5.8 Descargado

| Elemento   | Copy                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------- |
| Estado     | Descargado                                                                                     |
| Título     | Descargado                                                                                     |
| Cuerpo     | El archivo está en tu dispositivo. El editor sigue disponible por si quieres ajustar algo más. |
| Primaria   | Descargar otra vez                                                                             |
| Secundaria | Crear otra imagen                                                                              |
| Terciaria  | Seguir editando                                                                                |

## 6. Errores y estados transversales

### 6.1 Error de procesamiento

Cabecera común: Estado **Error de procesamiento**, título **El recorte no
terminó**, acción primaria **Reintentar** (recibe el foco), secundaria
**Cambiar imagen** y `<details>` «Detalles técnicos» con causa, `Código:
<code>` y `Referencia: <requestId>`.

| Código              | Título                          | Cuerpo                                                                                                 | Detalle técnico              |
| ------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------- |
| `processing_failed` | Hubo un problema temporal.      | Tu archivo sigue en memoria y no tienes que volver a subirlo.                                          | Error temporal del servicio. |
| `timeout`           | El recorte tardó demasiado.     | Tu archivo sigue en memoria y puedes reintentar sin volver a subirlo.                                  | Tiempo de espera agotado.    |
| `server_error`      | El servicio no está disponible. | Es un fallo temporal del servicio. Tu archivo sigue en memoria y no tienes que volver a subirlo.       | Error del servidor.          |
| `network`           | No pudimos conectar.            | Revisa tu conexión e inténtalo de nuevo. Tu archivo sigue en memoria y no tienes que volver a subirlo. | Fallo de red.                |

La copy nunca culpa al usuario ni dice «error tuyo»/«inválido» para fallos del
servicio; «Tu archivo sigue en memoria…» aparece en los cuatro casos.

### 6.2 Límite temporal (429)

| Elemento   | Copy                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Estado     | Límite temporal                                                                                 |
| Título     | Espera un momento                                                                               |
| Cuerpo     | Se alcanzó el límite temporal de recortes. Para cuidar el servicio, espera antes de reintentar. |
| Cuenta     | Podrás reintentar en 00:20 (formato `mm:ss`)                                                    |
| Primaria   | Reintentar en 00:20 (deshabilitado hasta 0; luego «Reintentar»)                                 |
| Disponible | Ya puedes reintentar.                                                                           |
| Secundaria | Cambiar imagen                                                                                  |

### 6.3 Sin conexión

| Elemento | Copy                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------- |
| Estado   | Sin conexión                                                                                   |
| Banner   | **Sigues dentro.** Sin conexión. Puedes seguir editando y exportar el resultado que ya tienes. |
| Acción   | Reintentar conexión                                                                            |
| Toast    | Conexión restablecida. El resultado sigue disponible.                                          |
| Anuncio  | Sin conexión. Puedes seguir con lo que ya tienes.                                              |

El estado base sigue visible y editable (no bloqueante): panel, stage y
exportación permanecen disponibles; las etapas de procesamiento se congelan.

### 6.4 Cambios sin descargar

| Elemento   | Copy                                                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- |
| Eyebrow    | Cambios sin descargar                                                                                                   |
| Título     | ¿Salir sin descargar?                                                                                                   |
| Cuerpo     | Has ajustado el fondo o el encuadre. Si sales ahora, perderás esos cambios. Puedes seguir editando o descargar primero. |
| Primaria   | Seguir editando                                                                                                         |
| Secundaria | Salir sin descargar                                                                                                     |

También se advierte en `beforeunload` del navegador cuando hay cambios sin
exportar (incluido mientras se está sin conexión); exportar con éxito limpia la
advertencia.

La acción segura es la primaria. «Salir sin descargar» no se presenta como
recomendada.

### 6.5 Privacidad

| Elemento | Copy                                                                                                                                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eyebrow  | Privacidad                                                                                                                                                                                                                         |
| Título   | Qué pasa con tu imagen                                                                                                                                                                                                             |
| Cuerpo   | Procesamos tu imagen en memoria para separar el sujeto y componer el fondo. El archivo original no se sube a un almacenamiento permanente.                                                                                         |
| Lista    | No pedimos cuenta, correo ni teléfono. · No usamos tus imágenes para entrenar modelos. · No enviamos la imagen a proveedores externos sin tu consentimiento explícito. · Los logs no contienen la imagen ni el nombre del archivo. |
| Cierre   | El resultado se genera en tu navegador. Si usas un fondo propio, también se queda en tu dispositivo.                                                                                                                               |
| Acción   | Entendido                                                                                                                                                                                                                          |

## 7. Toasts

| Momento                | Copy                                                            | Tono    |
| ---------------------- | --------------------------------------------------------------- | ------- |
| Imagen validada        | Imagen lista. Ya puedes quitar el fondo.                        | info    |
| Recorte terminado      | Listo. Elige un fondo o descarga el PNG.                        | success |
| Proceso cancelado      | Procesamiento cancelado. Tu imagen sigue aquí.                  | info    |
| Rate limit activo      | Espera 01:59 antes de reintentar.                               | info    |
| Conexión restablecida  | Conexión restablecida. El resultado sigue disponible.           | success |
| Comparar sin resultado | Primero quita el fondo para comparar la imagen.                 | info    |
| Fondo IA aplicado      | Fondo generado por IA. Revísalo antes de descargar.             | success |
| Descarga completada    | Descargado <filename>. (con aviso de reducción si aplica)       | success |
| Exportación cancelada  | Exportación cancelada. Tu composición sigue aquí.               | info    |
| Fondo propio aplicado  | Fondo aplicado. Se queda en tu navegador.                       | success |
| Transición bloqueada   | Termina o cancela el proceso actual antes de cambiar de imagen. | info    |
| Reconexión fallida     | No se pudo reanudar la conexión. Inténtalo de nuevo.            | info    |
| Legal pendiente        | Contenido legal y de licencias pendiente de F15.                | info    |
| Demo reiniciada        | Demo reiniciada.                                                | info    |

## 8. Etiquetas de acciones

| Acción                 | Etiqueta                                               |
| ---------------------- | ------------------------------------------------------ |
| Subir / elegir archivo | Subir imagen · Elegir otro · Cambiar                   |
| Procesar               | Quitar fondo                                           |
| Cancelar proceso       | Cancelar · Cancelar y conservar la imagen              |
| Editar                 | Editar fondo · Seguir editando                         |
| Comparar               | Comparar · Comparar antes / después · Volver al editor |
| Descargar              | Descargar · Descargar PNG · Descargar otra vez         |
| Nueva imagen           | Nueva · Crear otra imagen · Elegir otra imagen         |
| Reintentar             | Reintentar · Reintentar en 01:59                       |
| Cerrar                 | Cerrar · Cerrar exportación · Cerrar controles         |
| Tema                   | Tema · Cambiar tema                                    |

## 9. Reglas de accesibilidad del copy

- Los nombres accesibles incluyen el texto visible (2.5.3).
- Los botones solo-icono tienen `aria-label` («Cerrar exportación»).
- Los mensajes de error se anuncian con `role="alert"`; el texto visible y el
  anunciado son el mismo.
- Las etiquetas de los campos no son placeholders: el placeholder es un ejemplo,
  no la etiqueta.
- Los enlaces describen su destino («Leer el aviso de privacidad»), no «haz clic
  aquí».
- Los anuncios de estado son frases completas y no se repiten en cada píxel.

## 10. Pendiente

- Textos legales definitivos (términos, licencias, política de privacidad
  completa) → F15.
- Copy de la fotografía real y atribución → F05.
- Copy de errores de red/API definitivos cuando exista backend → F07+.
- Validación de comprensión con 5 usuarios → `USABILITY_TEST_KIT.md`.
