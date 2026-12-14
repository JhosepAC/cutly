# Inventario de componentes — F04–F06

> **Estado:** especificación cerrada. F05 implementó las primitivas de layout,
> controles básicos y feedback; F06 implementó el dropzone real, el selector de
> reemplazo y la preview. Tabs completos, `RadioCard`, `CompareSlider` avanzado y
> el editor real llegan en fases posteriores.
> **Fecha:** 2026-12-14
> **Fuente visual:** `prototype/index.html` + `prototype/prototype.css`.
> **Fuente de tokens:** `tokens/tokens.json` es la verdad; `tokens/tokens.css` la
> implementa.

Este inventario describe **qué componentes existen, qué variantes tienen, qué
estados deben cubrir y qué contrato de accesibilidad cumplen**. No es una librería
publicada: es el contrato que F05 debe implementar sin reinterpretar la UI.

## 1. Convenciones

- Los nombres son estables y se usan en código (`Button`, `Dialog`, `BottomSheet`…).
- Cada componente declara: propósito, variantes, estados, tokens y accesibilidad.
- Los estados mínimos son: `default`, `hover`, `active`, `focus-visible`,
  `disabled`, `loading` (si aplica), `error` (si aplica) y `selected` (si aplica).
- Ningún estado se comunica solo con color: siempre hay texto, icono, borde o
  forma.
- Los targets interactivos miden **≥ 44 × 44 px** o tienen separación equivalente.
- El foco visible usa `--shadow-focus-ring` o un anillo equivalente de 2 px con
  offset; nunca se elimina `outline` sin sustituto.
- Los componentes no introducen hex literales: consumen variables de
  `tokens.css`.

## 2. Resumen

### 2.1 Primitivas y layout

| ID   | Componente   | Variantes                           | Fase |
| ---- | ------------ | ----------------------------------- | ---- |
| L-01 | `Container`  | normal, estrecho                    | F05  |
| L-02 | `AppHeader`  | marketing, workspace                | F05  |
| L-03 | `SiteFooter` | marketing                           | F05  |
| L-04 | `Section`    | normal, tintada, FAQ                | F05  |
| L-05 | `SkipLink`   | única                               | F05  |
| L-06 | `Panel`      | lateral desktop, bottom sheet móvil | F05  |
| L-07 | `Stage`      | original, compuesto, skeleton       | F05  |
| L-08 | `MobileBar`  | 2 acciones, 3 acciones              | F05  |

### 2.2 Controles

| ID   | Componente          | Variantes                                              | Fase    |
| ---- | ------------------- | ------------------------------------------------------ | ------- |
| C-01 | `Button`            | primary, secondary, ghost, compact, block, large, icon | F05     |
| C-02 | `TextButton`        | inline                                                 | F05     |
| C-03 | `TextLink`          | inline, standalone                                     | F05     |
| C-04 | `Input`             | text, hex, textarea                                    | F05     |
| C-05 | `ColorInput`        | nativo `type=color`                                    | F06     |
| C-06 | `Range`             | escala, posición, calidad, comparación                 | F05     |
| C-07 | `Tabs`              | 5 pestañas del editor                                  | F06     |
| C-08 | `RadioCard`         | swatch, gradiente, biblioteca, formato                 | F06     |
| C-09 | `Segmented`         | tamaño de exportación                                  | F05     |
| C-10 | `Dropzone`          | landing, workspace                                     | F05/F06 |
| C-11 | `UploadZone`        | fondo propio                                           | F10     |
| C-12 | `ChipButton`        | presets de prompt IA                                   | F09     |
| C-13 | `ThemeToggle`       | icono + etiqueta / solo icono                          | F05     |
| C-14 | `Accordion`         | FAQ, detalles técnicos                                 | F05     |
| C-15 | `StateJump`         | **solo prototipo**, nunca en producto                  | —       |
| C-16 | `ImagePickerButton` | reemplazar imagen, compacto                            | F06     |

### 2.3 Feedback y estados

| ID   | Componente      | Variantes                              | Fase |
| ---- | --------------- | -------------------------------------- | ---- |
| F-01 | `StatusBar`     | listo, trabajando, error, sin conexión | F05  |
| F-02 | `OfflineBanner` | informativo + reintentar               | F05  |
| F-03 | `InlineError`   | landing, compacto                      | F05  |
| F-04 | `Spinner`       | sm, lg                                 | F05  |
| F-05 | `ProgressBar`   | indeterminada, corta                   | F05  |
| F-06 | `StageList`     | 5 etapas                               | F05  |
| F-07 | `Skeleton`      | stage, mini                            | F05  |
| F-08 | `Badge`         | estado, Beta, IA                       | F05  |
| F-09 | `Toast`         | success, info                          | F05  |
| F-10 | `LiveRegion`    | silenciosa                             | F05  |
| F-11 | `ErrorState`    | error de proceso, rate limit           | F05  |
| F-12 | `SuccessState`  | descargado                             | F05  |
| F-13 | `EmptyState`    | sin resultado / sin fondos             | F06  |

### 2.4 Superposiciones

| ID   | Componente      | Variantes                                   | Fase |
| ---- | --------------- | ------------------------------------------- | ---- |
| O-01 | `Dialog`        | exportar, cambios sin descargar, privacidad | F05  |
| O-02 | `BottomSheet`   | editor móvil, comparación móvil             | F05  |
| O-03 | `Backdrop`      | sheet, diálogo                              | F05  |
| O-04 | `CompareSlider` | stage + control de rango                    | F06  |
| O-05 | `Tooltip`       | ayuda contextual (opcional)                 | F06  |

## 3. Contrato por componente

### C-01 · Button

**Propósito:** acción explícita. Una sola acción primaria por bloque visible.

**Variantes**

| Variante    | Uso                                                 | Tokens                                                    |
| ----------- | --------------------------------------------------- | --------------------------------------------------------- |
| `primary`   | acción principal (Quitar fondo, Descargar, Generar) | `action`, `action-hover`, `action-ink`, `radius-md`       |
| `secondary` | alternativa segura (Comparar, Cancelar, Reintentar) | `surface`, `border-strong`, `text`, `radius-md`           |
| `ghost`     | acción terciaria (Cambiar, Seguir editando)         | transparente, `text-secondary`, `surface-subtle` en hover |
| `compact`   | header de workspace                                 | `min-height: 36px`, padding reducido                      |
| `block`     | panel y diálogos                                    | `width: 100%`                                             |
| `large`     | CTA de landing                                      | tipografía `body-large`, altura ≥ 52 px                   |
| `icon`      | cerrar, tema                                        | cuadrado ≥ 44 px, `aria-label` obligatorio                |

**Estados:** default, hover, active, focus-visible, disabled, loading (spinner +
texto, conserva ancho), error (nunca; el error vive en el mensaje).

**Accesibilidad**

- `<button type="button">`; nunca un `div` con `role="button"` salvo el dropzone,
  que además gestiona teclado.
- Nombre accesible por texto visible; si es solo icono, `aria-label`.
- `disabled` real solo cuando la acción no puede ejecutarse; si la acción está
  temporalmente bloqueada por cuenta atrás, se mantiene `disabled` y se anuncia el
  motivo en el texto del botón («Reintentar en 01:59»).
- El foco visible no se recorta (`overflow: visible` en contenedores).

### C-05 · ColorInput / selector de color

**Propósito:** elegir un color personalizado sin depender de un picker propio.

**Composición:** campo hex (`Input`, monoespaciado, 7 caracteres) + `<input
type="color">` nativo con `aria-label="Elegir color personalizado"`.

**Reglas**

- El hex se normaliza a mayúsculas y se valida con `/^#[0-9A-F]{6}$/i`.
- Un valor inválido no rompe la composición: se conserva el último válido y se
  anuncia el error con `aria-live` y el hint.
- El cambio se aplica en vivo; no hay botón «Aplicar».
- El texto del hint explica el formato: «Hex de 6 dígitos. El cambio se aplica en
  vivo.»

**Accesibilidad:** el control nativo conserva su semántica; el hex tiene `label`
visible y `aria-describedby` al hint. El color no es el único indicador de la
selección: el swatch activo muestra check y borde.

### C-06 · Range

**Propósito:** ajustes continuos (tamaño, posición, calidad, comparación).

**Reglas**

- Siempre acompañado de `label` visible y `<output>` con el valor actual.
- `aria-valuetext` cuando el número no se explica solo (`50 %`, `100 %`, `90 %`).
- Paso de 1; el rango de comparación va de 0 a 100.
- El tirador de comparación se controla con flechas, `Inicio` y `Fin`; el
  `<input type="range">` es la fuente de verdad y el overlay refleja el valor.
- En móvil, el control no queda bajo el pulgar: se separa del borde inferior ≥ 16
  px y el sheet tiene scroll interno.

### C-07 · Tabs

**Propósito:** organizar las opciones de fondo del editor.

**Estructura:** `role="tablist"` + `role="tab"` + `role="tabpanel"`.

**Reglas**

- Una pestaña activa (`aria-selected="true"`, `tabindex="0"`); el resto
  `tabindex="-1"`.
- Flechas izquierda/derecha mueven el foco y activan; `Inicio`/`Fin` van a los
  extremos.
- El panel activo se muestra; los demás usan `hidden`.
- La pestaña **IA** solo existe si el flag está activo. Al desactivarlo se retira
  del DOM visible y el foco se mueve a «Color».
- Los tabs caben en una fila a 1440 px y hacen wrap controlado en anchos menores;
  nunca provocan scroll horizontal.

### C-08 · RadioCard

**Propósito:** selección visual de swatch, gradiente, fondo de biblioteca o
formato de exportación.

**Estructura:** `<label>` que envuelve un `<input type="radio">` real + contenido
visual.

**Reglas**

- El input real conserva el foco y el estado `checked`; el visual es decorativo
  (`aria-hidden` en el check).
- Selección = borde de 2 px + check + nombre; no solo color.
- El nombre siempre es texto, nunca solo una muestra.
- En exportación cada tarjeta incluye formato, consecuencia («Transparencia», «Con
  fondo») y nota («Recomendado», «Más ligero», «Experimental»).

### C-10 · Dropzone

**Propósito:** punto único de entrada de la imagen.

**Estructura:** `<button type="button">` nativo con `aria-labelledby` y
`aria-describedby`; input de archivo `sr-only` con `aria-label="Elegir archivo
de imagen"`. El input nunca recibe foco por tabulación: el botón es el control.

**Interacciones**

- Clic, `Enter`/`Espacio` abren el selector.
- Drag & drop con estado `dragover` visible (borde, fondo sutil, texto «Suelta
  para cargar»).
- Pegar con `Ctrl/Cmd+V` desde el documento mediante `useImagePaste`.
- Progreso real de lectura y estado `busy` mientras se prepara la imagen.
- El texto visible incluye formatos, peso y megapíxeles antes de elegir.

**Accesibilidad:** el nombre accesible debe ser «Arrastra una imagen aquí» y el
hint debe anunciar los límites. El dropzone no es el único camino: el CTA final,
la tarjeta del archivo y `ImagePickerButton` también abren el selector.

### C-16 · ImagePickerButton

**Propósito:** reemplazar la imagen sin volver al estado inicial.

**Estructura:** `<button>` nativo con texto visible («Cambiar imagen», «Elegir
otra») más un input de archivo `sr-only` con `aria-label="Elegir archivo de
imagen"`. Acepta JPEG, PNG y WebP.

**Estados:** default, hover, focus-visible, disabled mientras la carga está en
curso. No introduce un segundo dropzone ni un selector visible adicional.

### O-01 · Dialog

**Propósito:** decisiones que interrumpen (exportar, salir sin descargar,
privacidad).

**Reglas**

- Usa `<dialog>` nativo con `showModal()`.
- `aria-labelledby` apunta al título; el cuerpo se describe con texto visible.
- El foco entra en el primer control relevante y queda atrapado.
- `Escape` cierra; el botón de cerrar tiene nombre accesible.
- Al cerrar, el foco vuelve al disparador.
- La acción segura es la primaria: «Seguir editando» antes que «Salir sin
  descargar».
- En móvil, margen mínimo de 10 px y ancho completo disponible; nunca supera el
  viewport.

### O-02 · BottomSheet

**Propósito:** panel de edición en móvil sin tapar la composición de forma
permanente.

**Reglas**

- `position: fixed; bottom: 0; max-height: 86dvh;` con scroll interno y cabecera
  sticky.
- Se abre desde «Fondo» y desde el estado `editor`/`ai`.
- `role="dialog"` implícito por `<aside aria-label>` + gestión de foco; se marca
  `inert` cuando está cerrado.
- Foco atrapado mientras está abierto; `Escape`, aspa y backdrop lo cierran y
  devuelven el foco al disparador.
- La barra inferior queda cubierta mientras el sheet está abierto.
- `prefers-reduced-motion`: sin animación de entrada/salida.

### O-04 · CompareSlider

**Propósito:** comparación honesta antes/después.

**Reglas**

- El overlay del «antes» se recorta con `clip-path` según el valor del range.
- Etiquetas «Antes» y «Después» siempre visibles, no solo al interactuar.
- El range tiene `aria-valuetext` en porcentaje y responde a flechas.
- La comparación no modifica la composición ni el historial.
- En móvil el control vive en el sheet; el stage conserva la composición.

### F-03 · InlineError

**Propósito:** error accionable junto al control que lo provoca.

**Reglas**

- `role="alert"` y texto completo: qué pasó + qué hacer.
- El botón de recuperación está dentro del bloque («Elegir otro»).
- No se usa solo un icono ni un borde rojo.
- Al aparecer, el foco se mueve al botón de recuperación (no al título), para que
  el teclado pueda actuar sin recorrer todo el documento.
- Los mensajes de archivo inválido cubren: formato/lectura, peso y archivo dañado.

### F-04 · Spinner y F-05 · ProgressBar

**Reglas**

- El spinner es decorativo (`aria-hidden`); el estado se anuncia por texto y
  `aria-live`.
- La barra es indeterminada a propósito: no se inventan porcentajes. Usa
  `role="progressbar"` con `aria-valuetext="En curso"`.
- `prefers-reduced-motion` reduce la animación a ~0.01 ms y mantiene el texto de
  estado.

### F-06 · StageList

**Propósito:** mostrar las 5 etapas reales del recorte.

**Estados:** `is-done` (check), `is-current` (punto animado + texto), pendiente
(círculo vacío). El estado actual se anuncia en la región viva.

**Reglas:** no hay porcentaje; el usuario sabe en qué etapa está y que puede
cancelar conservando la imagen.

### F-09 · Toast y F-10 · LiveRegion

- `Toast`: `aria-live="polite"`, `aria-atomic="true"`, se autodestruye sin robar
  foco. Tonos `success` e `info`; nunca se usa para errores críticos.
- `LiveRegion`: región `sr-only` para anuncios de estado y de foco. No duplica el
  texto visible de forma molesta: los anuncios son frases cortas.

## 4. Matriz de estados obligatoria

| Componente        | Default | Hover | Active | Focus | Disabled | Loading | Error | Selected |
| ----------------- | :-----: | :---: | :----: | :---: | :------: | :-----: | :---: | :------: |
| Button            |   ✅    |  ✅   |   ✅   |  ✅   |    ✅    |   ✅    |   —   |    —     |
| TextButton        |   ✅    |  ✅   |   ✅   |  ✅   |    ✅    |    —    |   —   |    —     |
| TextLink          |   ✅    |  ✅   |   ✅   |  ✅   |    —     |    —    |   —   |    —     |
| Input             |   ✅    |   —   |   —    |  ✅   |    ✅    |    —    |  ✅   |    —     |
| Range             |   ✅    |  ✅   |   ✅   |  ✅   |    ✅    |    —    |   —   |    —     |
| Tabs              |   ✅    |  ✅   |   ✅   |  ✅   |    ✅    |    —    |   —   |    ✅    |
| RadioCard         |   ✅    |  ✅   |   ✅   |  ✅   |    ✅    |    —    |   —   |    ✅    |
| Dropzone          |   ✅    |  ✅   |   ✅   |  ✅   |    ✅    |   ✅    |  ✅   |    —     |
| ImagePickerButton |   ✅    |  ✅   |   ✅   |  ✅   |    ✅    |    —    |   —   |    —     |
| Dialog            |   ✅    |   —   |   —    |  ✅   |    —     |    —    |   —   |    —     |
| BottomSheet       |   ✅    |   —   |   —    |  ✅   |    —     |    —    |   —   |    —     |
| Toast             |   ✅    |   —   |   —    |   —   |    —     |    —    |   —   |    —     |
| CompareSlider     |   ✅    |  ✅   |   ✅   |  ✅   |    —     |    —    |   —   |    —     |

## 5. Reglas de implementación para F05+

1. Un componente = un archivo con tipos, estilos y story/test cuando exista
   Storybook o equivalente.
2. Los estados se implementan con atributos (`data-state`, `aria-*`), no con
   clases ad hoc dispersas.
3. Los colores salen de `var(--color-*)`; los tamaños de `var(--space-*)`.
4. El foco se prueba con teclado en cada PR que toque un componente.
5. Todo componente nuevo se añade a este inventario antes de fusionarse.
6. La versión React no debe copiar el HTML del prototipo sin adaptar la semántica:
   el prototipo es la referencia visual y de comportamiento, no el código final.
7. Los componentes del prototipo marcados «solo prototipo» (`StateJump`, barra
   `proto-bar`) no se implementan en producto.

## 6. Componentes deliberadamente ausentes

| Componente              | Por qué no está en F04                                     |
| ----------------------- | ---------------------------------------------------------- |
| Modal de consentimiento | No hay cookies/tracking invasivo; el aviso es informativo. |
| Login / cuenta          | El producto no tiene cuentas.                              |
| Upload múltiple         | El flujo es una imagen por recorte.                        |
| Historial de proyectos  | No hay persistencia; el editor vive en memoria.            |
| Onboarding por pasos    | La landing y el estado «Lista» ya explican el flujo.       |
| Selector de idioma      | Español único en F04; se reevalúa si hay demanda.          |

Añadir cualquiera de estos exige una decisión en `DECISIONS.md` y una revisión de
alcance.
