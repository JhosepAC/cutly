# Anotaciones de accesibilidad — F04

> **Estado:** especificación y verificación automatizada cerradas. Validación con
> usuarios confirmada el 2026-12-12. Medición con lectores de pantalla reales
> **pendiente** para F05/F14.
> **Fecha:** 2026-12-12
> **Objetivo:** WCAG 2.2 nivel AA en las pantallas y estados del prototipo.
> **Referencias:** `tokens/tokens.json`, `prototype/index.html`,
> `scripts/check-design-tokens.mjs`, `scripts/check-prototype.mjs`.

## 1. Principios

1. **Nada depende solo del color.** Estados, selección y errores añaden texto,
   icono, borde o forma.
2. **Teclado primero.** Todo lo que se puede hacer con ratón o gesto se puede
   hacer con teclado.
3. **El foco siempre se ve y nunca se tapa.** Anillo de 2 px con offset; el
   contenido fijo no lo oculta.
4. **Los errores dicen qué pasó y qué hacer.** Sin culpar al usuario.
5. **El movimiento es opcional.** `prefers-reduced-motion` desactiva animaciones.
6. **Las regiones vivas anuncian sin robar foco.** Los cambios de estado se
   comunican una vez, en frases cortas.

## 2. Contraste medido

Todos los pares declarados en `tokens.json` se comprueban con
`pnpm design:check:tokens`. Resultado de referencia: **42/42 OK** en 2 temas.

### 2.1 Modo claro

| Par                             | Ratio   | Mínimo | Uso                          |
| ------------------------------- | ------- | ------ | ---------------------------- |
| `text` / `bg`                   | 18,04:1 | 4,5    | Texto principal              |
| `text` / `surface`              | 19,22:1 | 4,5    | Texto sobre tarjetas         |
| `text-secondary` / `bg`         | 7,09:1  | 4,5    | Texto secundario             |
| `text-secondary` / `surface`    | 7,56:1  | 4,5    | Texto secundario en tarjetas |
| `text-muted` / `bg`             | 4,96:1  | 4,5    | Texto atenuado               |
| `text-muted` / `surface`        | 5,28:1  | 4,5    | Texto atenuado en tarjetas   |
| `text-muted` / `surface-subtle` | 4,63:1  | 4,5    | Texto atenuado en panel      |
| `action-ink` / `action`         | 14,84:1 | 4,5    | Texto sobre botón lima       |
| `link` / `bg`                   | 5,14:1  | 4,5    | Enlaces                      |
| `link` / `surface`              | 5,47:1  | 4,5    | Enlaces en tarjetas          |
| `danger` / `danger-bg`          | 5,91:1  | 4,5    | Error sobre fondo de error   |
| `danger` / `surface`            | 6,47:1  | 4,5    | Error sobre superficie       |
| `warning` / `warning-bg`        | 6,84:1  | 4,5    | Advertencia                  |
| `warning` / `surface`           | 7,09:1  | 4,5    | Advertencia en tarjetas      |
| `success` / `success-bg`        | 6,81:1  | 4,5    | Éxito                        |
| `success` / `surface`           | 7,13:1  | 4,5    | Éxito en tarjetas            |
| `focus` / `bg`                  | 5,14:1  | 3,0    | Anillo de foco               |
| `focus` / `surface`             | 5,47:1  | 3,0    | Anillo de foco en tarjetas   |
| `border-strong` / `surface`     | 3,77:1  | 3,0    | Borde de control             |
| `border-strong` / `bg`          | 3,54:1  | 3,0    | Borde de control             |
| `focus-on-accent` / `action`    | 14,84:1 | 3,0    | Foco dentro de lima          |

### 2.2 Modo oscuro

| Par                             | Ratio   | Mínimo | Uso                          |
| ------------------------------- | ------- | ------ | ---------------------------- |
| `text` / `bg`                   | 18,04:1 | 4,5    | Texto principal              |
| `text` / `surface`              | 16,73:1 | 4,5    | Texto sobre tarjetas         |
| `text-secondary` / `bg`         | 12,49:1 | 4,5    | Texto secundario             |
| `text-secondary` / `surface`    | 11,58:1 | 4,5    | Texto secundario en tarjetas |
| `text-muted` / `bg`             | 7,50:1  | 4,5    | Texto atenuado               |
| `text-muted` / `surface`        | 6,95:1  | 4,5    | Texto atenuado en tarjetas   |
| `text-muted` / `surface-subtle` | 6,23:1  | 4,5    | Texto atenuado en panel      |
| `action-ink` / `action`         | 14,84:1 | 4,5    | Texto sobre botón lima       |
| `link` / `bg`                   | 12,99:1 | 4,5    | Enlaces                      |
| `link` / `surface`              | 12,05:1 | 4,5    | Enlaces en tarjetas          |
| `danger` / `danger-bg`          | 6,35:1  | 4,5    | Error sobre fondo de error   |
| `danger` / `surface`            | 6,44:1  | 4,5    | Error sobre superficie       |
| `warning` / `warning-bg`        | 9,69:1  | 4,5    | Advertencia                  |
| `warning` / `surface`           | 10,68:1 | 4,5    | Advertencia en tarjetas      |
| `success` / `success-bg`        | 9,38:1  | 4,5    | Éxito                        |
| `success` / `surface`           | 10,23:1 | 4,5    | Éxito en tarjetas            |
| `focus` / `bg`                  | 12,99:1 | 3,0    | Anillo de foco               |
| `focus` / `surface`             | 12,05:1 | 3,0    | Anillo de foco en tarjetas   |
| `border-strong` / `surface`     | 3,71:1  | 3,0    | Borde de control             |
| `border-strong` / `bg`          | 4,00:1  | 3,0    | Borde de control             |
| `focus-on-accent` / `action`    | 14,84:1 | 3,0    | Foco dentro de lima          |

> Los pares con fondo semitransparente (`scrim`) no se usan para texto: solo como
> capa. El contenido de los diálogos vive sobre `surface`, que sí está medido.

## 3. Semántica y estructura

| Requisito                    | Implementación                                                 |
| ---------------------------- | -------------------------------------------------------------- |
| Idioma                       | `<html lang="es">`                                             |
| Título de página             | «Cutly — Prototipo F04» (en producto: título por estado)       |
| Bypass                       | `<a class="skip-link" href="#main">Saltar al contenido</a>`    |
| Landmarks                    | `header`, `nav`, `main#main`, `aside`, `footer`                |
| Encabezados                  | Un `h1` por pantalla; jerarquía `h2`/`h3` sin saltos           |
| Región principal enfocable   | `main tabindex="-1"` para el skip link                         |
| Estados                      | `hidden`, `disabled`, `aria-selected`, `aria-pressed`, `inert` |
| Iconos decorativos           | `aria-hidden="true"` + `focusable="false"` en el sprite        |
| Imágenes SVG con significado | `role="img"` + `aria-label` específico                         |
| Formularios                  | `label` visible o `aria-label`; hints con `aria-describedby`   |
| Diálogos                     | `<dialog>` nativo + `aria-labelledby`                          |

## 4. Orden de foco y teclado

### 4.1 Orden global

```text
Skip link
→ barra de prototipo (solo demo; no existe en producto)
→ header (marca, navegación, tema)
→ main
   → landing: dropzone, enlace de privacidad, CTA, footer
   → workspace: acciones del stage, panel de edición, barra móvil
→ diálogo abierto (foco atrapado)
→ vuelta al disparador al cerrar
```

Reglas:

- El orden visual y el orden de tabulación coinciden.
- Los bloques `hidden` no reciben foco.
- El panel móvil cerrado lleva `inert`; al abrirse, el foco entra en el sheet y
  queda atrapado.
- Al cerrar un diálogo o sheet, el foco vuelve al botón que lo abrió.
- Al mostrar un error de archivo, el foco va al botón «Elegir otra», no al título.
- Al mostrar un error de procesamiento, el foco va a «Reintentar»
  (`InlineError` con `focusAction`).
- Al entrar en la comparación, el foco va al tirador (`#compare-range`).
- Al cambiar de estado mediante el selector del prototipo, el foco va al control
  principal del estado (excepto `invalid` y `privacy`, que gestionan su propio
  foco).

### 4.2 Mapa de teclado

| Tecla                             | Acción                                                |
| --------------------------------- | ----------------------------------------------------- |
| `Tab` / `Shift+Tab`               | Avanzar/retroceder en el orden de foco                |
| `Enter` / `Espacio`               | Activar botón, enlace, dropzone, tab, radio, checkbox |
| `Escape`                          | Cerrar diálogo, bottom sheet o comparación            |
| `←` / `→`                         | Tabs, sliders, tirador de comparación (±1)            |
| `↑` / `↓`                         | Sliders (incremento/decremento)                       |
| `PageUp` / `PageDown`             | Tirador de comparación (±10)                          |
| `Inicio` / `Fin`                  | Primer/último tab; extremo del slider (0 / 100)       |
| `Ctrl/Cmd+V`                      | Pegar imagen desde el portapapeles en la landing      |
| `Ctrl/Cmd+Z`                      | Deshacer cambio de fondo/encuadre                     |
| `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y` | Rehacer                                               |

No hay atajos de una sola tecla que interfieran con tecnologías de asistencia.

## 5. Componentes interactivos

### 5.1 Dropzone

- `role="button"`, `tabindex="0"`, `aria-labelledby="drop-title"`,
  `aria-describedby="drop-help drop-formats"`.
- Responde a `Enter` y `Espacio`; el input de archivo real está oculto pero
  enfocable por el flujo del dropzone.
- Drag & drop no es el único camino: clic, CTA y pegar.
- El estado `dragover` añade texto y borde, no solo color.

### 5.2 Tabs

- `role="tablist"`, `role="tab"`, `role="tabpanel"`.
- Solo el tab activo es tabulable; flechas/Inicio/Fin mueven y activan.
- Cada panel tiene `aria-labelledby` al tab.
- La pestaña IA se elimina si el flag está apagado; el foco se reubica.

### 5.3 Sliders

- `label` visible + `output` con el valor (`<output htmlFor="compare-range">` en
  comparación).
- `aria-valuetext` en comparación («50 %», valor exacto del tirador) y calidad
  («90 %»); el de comparación se actualiza con cada cambio de valor.
- El tirador de comparación tiene ayuda asociada con `aria-describedby`
  («Usa las flechas izquierda y derecha para mover el tirador; Inicio y Fin lo
  llevan a los extremos.») y recibe foco al entrar en `comparing`.
- Teclado del tirador: flechas ±1, `PageUp`/`PageDown` ±10, `Inicio` 0, `Fin`
  100, `Escape` vuelve al editor.
- No hay gestos obligatorios: flechas y clic en la pista.

### 5.4 Diálogos y bottom sheet

- `<dialog>` nativo para los tres diálogos.
- El sheet móvil usa `inert` cuando está cerrado y foco atrapado cuando está
  abierto.
- `Escape`, aspa y backdrop cierran; el foco vuelve al disparador.
- El backdrop no es el único cierre: siempre hay botón visible.
- Los diálogos no superan el viewport y tienen scroll interno.

### 5.5 Comparación

- El overlay y las leyendas visuales están marcados `aria-hidden`; la
  información accesible vive en el rango, su etiqueta visible, el `<output>` y
  la descripción del stage.
- El rango es la fuente de verdad; el arrastre con puntero es una mejora.
- El rango expone `aria-valuetext` exacto («50 %») y `aria-describedby` con la
  ayuda de teclado; `Escape` sale de la comparación.
- La comparación no altera el historial ni la composición; el botón «Descargar
  PNG» sigue disponible.

### 5.6 Transparencia y estados

- **Vista de transparencia:** botón con `aria-pressed` que alterna «Ver
  transparencia» / «Ver fondo»; cambia la etiqueta y descripción del canvas
  (`Vista de transparencia de …: recorte sobre fondo transparente…`) sin tocar
  la composición. Solo aparece con fondo opaco y se reinicia al cambiar de
  imagen o elegir fondo transparente.
- **Progreso:** lista de 5 etapas con `aria-current="step"` en la actual; sin
  `progressbar` ni porcentajes en el procesamiento. El aviso de proceso lento
  añade texto, no solo color.
- **Errores:** bloque `role="alert"` con título/cuerpo/acción y foco en
  «Reintentar»; «Cambiar imagen» como salida; `<details>` «Detalles técnicos»
  con causa, código y referencia.
- **Límite temporal:** el botón de reintento está deshabilitado durante la
  cuenta atrás y muestra el tiempo restante en texto; al terminar se habilita y
  anuncia «Ya puedes reintentar.».
- **Sin conexión:** banner con texto «Sigues dentro. Sin conexión.» y botón
  «Reintentar conexión»; editar/exportar sigue disponible y las etapas de
  procesamiento no avanzan.
- **Estados vacíos:** «Aún no hay imagen» y la descripción de cómo empezar; sin
  alertas ni canvas.

## 6. Mensajes y regiones vivas

Implementación F13 (`announcementFor(state)` en `src/lib/state/announcements.ts`,
renderizada en `#live-region`):

| Situación               | Anuncio                                                                                       |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| Inicio (`idle`)         | «Listo. Elige, arrastra o pega una imagen para empezar.»                                      |
| Validando               | «Comprobando la imagen y corrigiendo la orientación.»                                         |
| Archivo inválido        | «El archivo no es válido. Puedes elegir otro.»                                                |
| Lista (`ready`)         | «Imagen validada y lista. Preview disponible.»                                                |
| Procesando              | «Etapa n de 5: <etapa>. Puedes cancelar y conservar la imagen.»                               |
| Proceso largo           | «Etapa n de 5: <etapa>. Está tardando un poco más de lo habitual; puedes esperar o cancelar.» |
| Resultado               | «Resultado simulado. Puedes editar el fondo o descargar.»                                     |
| Editor                  | «Editando el fondo de la composición simulada.»                                               |
| Comparación             | «Comparando antes y después (simulado).»                                                      |
| Exportando              | «Preparando la descarga. Componiendo la imagen en tu navegador.»                              |
| Descargado              | «Descarga completada. El archivo está en tu dispositivo.»                                     |
| Error                   | «El recorte no terminó. <título> <cuerpo>»                                                    |
| Rate limit              | «Límite temporal activo. Espera antes de reintentar.»                                         |
| Sin conexión            | «Sin conexión. Puedes seguir con lo que ya tienes.»                                           |
| Cambios sin descargar   | «Diálogo de cambios sin descargar.»                                                           |
| IA aplicada             | «Fondo generado por IA aplicado. Revísalo antes de descargar.»                                |
| Cambio deshecho/rehecho | «Cambio deshecho.» / «Cambio rehecho.»                                                        |

Reglas:

- `#live-region` es un único nodo `role="status"` `aria-live="polite"`
  `aria-atomic="true"` que no se remonta al cambiar de estado.
- Los cambios de `export_progress` no generan un anuncio nuevo (solo el cambio
  de estado visible).
- Los toasts usan `role="status"` + `aria-live="polite"` y no roban foco;
  incluyen «Conexión restablecida. El resultado sigue disponible.» y
  «Exportación cancelada. Tu composición sigue aquí.».
- Los errores usan `role="alert"` en el bloque correspondiente y el texto visible
  coincide con el anunciado.
- No se anuncian cambios en cada píxel del slider; el tirador no forma parte de
  `#live-region`, su valor se lee por `aria-valuetext`/`<output>`.
- Los anuncios de procesamiento y la región viva nunca contienen `%`.

## 7. Movimiento y timing

- `prefers-reduced-motion: reduce` reduce animaciones y transiciones a `0.01ms`.
- El spinner sigue existiendo como forma, pero sin rotación perceptible; el texto
  de estado comunica el progreso.
- No hay contenido que parpadee más de 3 veces por segundo.
- La cuenta atrás del rate limit informa, no bloquea una tarea en curso: el
  usuario puede seguir editando y descargar lo que ya tiene.
- El procesamiento se puede cancelar y conserva la imagen.

## 8. Criterios WCAG 2.2 AA aplicables

| Criterio                               | Estado | Nota                                                        |
| -------------------------------------- | ------ | ----------------------------------------------------------- |
| 1.1.1 Contenido no textual             | ✅     | SVG decorativos ocultos; retratos con `role="img"` y nombre |
| 1.3.1 Información y relaciones         | ✅     | Landmarks, encabezados, listas, fieldsets                   |
| 1.3.4 Orientación                      | ✅     | Sin bloqueo de orientación                                  |
| 1.3.5 Identificar el propósito         | ✅     | Sin datos personales; el archivo se describe                |
| 1.4.1 Uso del color                    | ✅     | Check, borde, texto e iconos                                |
| 1.4.3 Contraste (mínimo)               | ✅     | 42/42 pares medidos                                         |
| 1.4.4 Cambio de tamaño del texto       | ✅     | `rem` + reflow verificado                                   |
| 1.4.10 Reflow                          | ✅     | 320 px y zoom 200 % verificados                             |
| 1.4.11 Contraste no textual            | ✅     | Bordes y foco ≥ 3:1                                         |
| 1.4.12 Espaciado del texto             | ✅     | Sin alturas fijas que recorten                              |
| 1.4.13 Contenido al pasar/recibir foco | ✅     | Sin tooltips que tapen; detalles técnicos son `details`     |
| 2.1.1 Teclado                          | ✅     | Todos los controles accesibles                              |
| 2.1.2 Sin trampa de teclado            | ✅     | Foco atrapado solo en modales, con salida                   |
| 2.2.1 Tiempo ajustable                 | ✅     | La espera no destruye el trabajo; se puede seguir editando  |
| 2.2.2 Pausar, detener, ocultar         | ✅     | Sin movimiento automático esencial                          |
| 2.3.1 Tres destellos                   | ✅     | Sin destellos                                               |
| 2.4.1 Evitar bloques                   | ✅     | Skip link                                                   |
| 2.4.2 Título de página                 | ✅     | Título único                                                |
| 2.4.3 Orden del foco                   | ✅     | Coincide con el orden visual                                |
| 2.4.4 Propósito de los enlaces         | ✅     | Texto autoexplicativo                                       |
| 2.4.6 Encabezados y etiquetas          | ✅     | Sin etiquetas vacías                                        |
| 2.4.7 Foco visible                     | ✅     | Anillo visible en todos los controles                       |
| 2.4.11 Foco no oculto (AA 2.2)         | ✅     | Header sticky con offset; sheet y diálogos no tapan el foco |
| 2.5.1 Gestos de puntero                | ✅     | Sin gestos multipunto obligatorios                          |
| 2.5.2 Cancelación de puntero           | ✅     | Acciones en `click`/`pointerup`                             |
| 2.5.3 Etiqueta en el nombre            | ✅     | El nombre accesible contiene el texto visible               |
| 2.5.4 Actuación por movimiento         | ✅     | Sin sensores                                                |
| 2.5.7 Movimientos de arrastre (AA 2.2) | ✅     | Comparador y drag & drop tienen alternativa                 |
| 2.5.8 Tamaño mínimo (AA 2.2)           | ✅     | Targets ≥ 44 px                                             |
| 3.1.1 Idioma de la página              | ✅     | `lang="es"`                                                 |
| 3.2.1 Al recibir el foco               | ✅     | Sin cambios de contexto                                     |
| 3.2.2 Al introducir datos              | ✅     | Sin envíos automáticos                                      |
| 3.2.3 Navegación coherente             | ✅     | Header y footer estables                                    |
| 3.2.4 Identificación coherente         | ✅     | Mismos nombres para mismas acciones                         |
| 3.2.6 Ayuda coherente (A 2.2)          | ✅     | Privacidad y ayuda en la misma posición                     |
| 3.3.1 Identificación de errores        | ✅     | Texto + `role="alert"`                                      |
| 3.3.2 Etiquetas o instrucciones        | ✅     | Límites visibles antes de subir                             |
| 3.3.3 Sugerencia de error              | ✅     | «Prueba con JPG, PNG o WebP…»                               |
| 3.3.4 Prevención de errores            | ✅     | Confirmación al salir con cambios                           |
| 3.3.7 Entrada redundante (A 2.2)       | ✅     | No se piden datos dos veces                                 |
| 3.3.8 Autenticación accesible (AA 2.2) | N/A    | No hay autenticación                                        |
| 4.1.2 Nombre, función, valor           | ✅     | Controles nativos + ARIA correcta                           |
| 4.1.3 Mensajes de estado               | ✅     | Región viva + `role="status"`                               |

> «✅» significa verificado en el prototipo por revisión estructural y
> automatizada. La validación con usuarios está confirmada; no sustituye la prueba
> con lector de pantalla real, pendiente para F05/F14.

## 9. Pruebas realizadas

1. **Contraste:** `pnpm design:check:tokens` → 42/42.
2. **Estructura:** el script del prototipo comprueba IDs duplicados, `aria-*`
   rotos, botones sin nombre/tipo, enlaces sin `href`, controles sin etiqueta,
   imágenes sin `alt`, `lang` y regiones vivas.
3. **Teclado:** flujo principal, diálogos, tabs, sheet móvil y comparación.
4. **Reflow:** 320 px y 200 % de texto.
5. **Reduced motion:** duración de animación ≈ 0.01 ms.
6. **Consola:** sin errores en los recorridos.

## 10. Pendiente y riesgos

| Pendiente                                         | Riesgo / mitigación                                                           |
| ------------------------------------------------- | ----------------------------------------------------------------------------- |
| Prueba con VoiceOver (macOS/iOS) y NVDA (Windows) | Puede revelar orden de anuncios o nombres poco claros; se corrige en F05/F14. |
| Test con 5 usuarios representativos               | Ejecutado y confirmado el 2026-12-12; cierre en `USABILITY_TEST_KIT.md`.      |
| Matriz de navegadores reales                      | Safari/iOS y Firefox pueden diferir en `dialog`, `inert`, `dvh`.              |
| Zoom 200 % en dispositivo físico                  | Verificado en Chromium emulado; falta prueba real.                            |
| Foco dentro de `details` técnicos                 | Revisar que el resumen sea alcanzable y anunciado.                            |
| Texto alternativo de la fotografía definitiva     | Se define en F05 con la imagen real.                                          |

## 11. Cómo mantenerlo

- Cualquier token nuevo debe añadir su par de contraste en `tokens.json`.
- Cualquier componente nuevo debe actualizar `COMPONENT_INVENTORY.md` y esta
  matriz.
- Un PR que cambie foco, orden de tabulación o copy de error debe ejecutar
  `pnpm design:check`.
- Las excepciones se documentan en `DECISIONS.md`, nunca se aplican en silencio.
