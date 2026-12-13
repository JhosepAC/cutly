# Especificación responsive — F04

> **Estado:** cerrado para revisión. Verificado automáticamente en el prototipo.
> **Fecha:** 2026-12-11
> **Referencias:** `tokens/tokens.json` (`layout`, `breakpoints`), `prototype/prototype.css`.

La UI debe ser usable **desde 320 CSS px**, con **zoom de texto al 200 %** y sin
scroll horizontal en ningún estado. El objetivo no es solo «que quepa»: la acción
principal y el mensaje de estado deben seguir siendo legibles y accionables.

## 1. Breakpoints

| Token | Valor   | Rango efectivo | Modo de layout        |
| ----- | ------- | -------------- | --------------------- |
| `sm`  | 320 px  | 0–639 px       | Móvil                 |
| `md`  | 640 px  | 640–1023 px    | Tablet / móvil grande |
| `lg`  | 1024 px | 1024–1279 px   | Desktop compacto      |
| `xl`  | 1280 px | ≥ 1280 px      | Desktop amplio        |

El prototipo usa `@media (min-width: 640px)`, `(min-width: 1024px)` y
`(min-width: 1280px)`. El diseño se construye **mobile-first**: la base es la
columna única y los breakpoints añaden columnas y densidades, no al revés.

## 2. Contenedores y medidas

| Elemento          | Valor                                |
| ----------------- | ------------------------------------ |
| Ancho máximo      | `1200px` (`--layout-container-max`)  |
| Padding lateral   | `clamp(16px, 4vw, 32px)`             |
| Medida de lectura | `68ch` (`--layout-measure`)          |
| Panel de edición  | `384px` en desktop                   |
| Stage máximo      | `560px` de ancho, proporción 4:5     |
| Altura de header  | `64px` en desktop, 56–60 px en móvil |
| Target táctil     | ≥ `44px`                             |
| Radio de foco     | anillo de 2 px + offset de 2 px      |

El stage nunca se estira más de `560px`: en pantallas grandes se centra y el panel
ocupa el espacio restante. En desktop el panel **no tapa** la composición; en móvil
se convierte en bottom sheet.

## 3. Comportamiento por viewport

### 3.1 Móvil (< 640 px)

- **Landing:** una columna. Header compacto con marca y tema. El hero muestra
  copy, dropzone y CTA de ancho completo. El ejemplo antes/después va debajo del
  copy, no al lado. Las secciones se apilan; los pasos pasan de fila a columna.
- **Workspace:** el stage ocupa el ancho disponible con margen de 16 px. La barra
  inferior fija ofrece **Fondo · Comparar · Descargar**. El panel de edición es un
  bottom sheet que se abre desde «Fondo» o al entrar en `editor`/`ai`.
- **Bottom sheet:** `max-height: 86dvh`, scroll interno, cabecera sticky con
  «Editar» y cerrar. El backdrop cubre el resto. La barra inferior queda cubierta
  mientras el sheet está abierto.
- **Diálogos:** ancho completo menos 20 px (10 px por lado), acciones apiladas.
- **Comparación:** el control de posición vive en el sheet; el stage conserva la
  composición y las etiquetas «Antes/Después».
- **Toasts:** ancho completo menos 16 px, sobre la barra inferior, sin tapar la
  acción principal.

### 3.2 Tablet (640–1023 px)

- La landing mantiene una columna para el copy y puede colocar el visual debajo o
  al lado según el espacio; el prototipo prioriza legibilidad y usa una columna
  hasta que el grid tiene espacio real.
- El workspace usa una columna con el panel debajo del stage; el bottom sheet
  sigue disponible si el ancho es de móvil grande.
- Los grids de contexto, pasos y FAQ pasan a 2 columnas cuando caben sin apretar.

### 3.3 Desktop (≥ 1024 px)

- **Landing:** grid de 2 columnas: copy + dropzone a la izquierda, ejemplo
  antes/después a la derecha. Secciones a ancho completo con `container`.
- **Workspace:** grid `minmax(0, 1fr) 384px`; stage a la izquierda, panel a la
  derecha. El panel tiene scroll propio si el contenido excede la altura.
- **Editor:** los 5 tabs caben en una fila; el bloque de ajuste queda visible sin
  tapar el stage.
- **Comparación:** stage grande + panel de comparación; el tirador se controla con
  ratón y teclado.
- **Diálogos:** ancho máximo ~560 px, centrados, con backdrop.

### 3.4 Desktop amplio (≥ 1280 px)

- Se mantiene el contenedor de `1200px`. El espacio extra se reparte como aire,
  no como columnas nuevas.
- El stage no supera `560px`; el panel conserva `384px`.
- La landing puede aumentar el tamaño del display, pero la medida de lectura no
  supera `68ch`.

## 4. Reflow y zoom 200 %

Requisito: a **640 px de ancho con el texto al 200 %** (equivalente a 320 CSS px
de contenido) no debe haber scroll horizontal ni contenido cortado.

Reglas:

- Tipografía en `rem`, no en `px` para texto.
- Los `clamp()` de display usan `vw` con mínimos en `rem`; al hacer zoom el texto
  crece y el layout refluye.
- Nada de anchos fijos en `px` para bloques de texto; `max-width` en `ch`.
- Las tablas y grids usan `minmax(0, 1fr)` para permitir encogimiento.
- Los botones pueden crecer en alto; el texto no se trunca con `ellipsis` en
  acciones críticas.
- Las imágenes y el stage usan `max-width: 100%` y proporción intrínseca.
- El panel del editor no usa `overflow: hidden` que recorte el foco.

Verificación automática: `scripts/check-prototype.mjs` recorre `landing`, `ready`,
`result`, `editor`, `compare` y `exported` a 640 × 900 con `font-size: 200%` y
falla si `scrollWidth > clientWidth + 1`.

## 5. Matriz de componentes por viewport

| Componente       | Móvil                         | Tablet                | Desktop                     |
| ---------------- | ----------------------------- | --------------------- | --------------------------- |
| Header marketing | marca + tema                  | marca + nav + tema    | marca + nav + tema          |
| Header workspace | marca + nueva + descargar     | completa              | completa                    |
| Dropzone         | ancho completo, alto ≥ 180 px | ancho completo        | columna izquierda           |
| Stage            | ancho completo, 4:5           | centrado, máx. 560 px | columna izquierda, máx. 560 |
| Panel            | bottom sheet 86dvh            | debajo del stage      | columna derecha 384 px      |
| Mobile bar       | visible                       | oculta si hay panel   | oculta                      |
| Tabs             | wrap controlado, 11 px        | una fila              | una fila                    |
| Diálogo          | casi ancho completo           | 90 %                  | 560 px centrado             |
| Comparación      | control en sheet              | control en panel      | control en panel            |
| Footer           | columnas apiladas             | 2 columnas            | 3 columnas                  |

## 6. Táctil, puntero y teclado

- Targets ≥ 44 px, con al menos 8 px de separación entre acciones destructivas y
  seguras.
- `hover` solo se aplica dentro de `@media (hover: hover) and (pointer: fine)`;
  en táctil no se depende de hover para descubrir acciones.
- El arrastre del comparador tiene alternativa por teclado (range) y por clic en
  la pista; no exige gesto fino.
- El drag & drop de archivos tiene alternativa por clic y por pegar.
- Los sliders no dependen de gestos: se pueden ajustar con flechas.
- No se implementan gestos de pan/pinch en F04; si llegan en F06+, deben tener
  equivalente con botones/sliders.

## 7. Safe areas y altura dinámica

- El workspace usa `min-height: 100dvh` para evitar saltos con la barra del
  navegador móvil.
- La barra inferior respeta `padding-bottom: env(safe-area-inset-bottom)`.
- El bottom sheet usa `max-height: 86dvh` y `padding-bottom` con safe area.
- Los diálogos usan `max-height: calc(100dvh - 32px)` y scroll interno.
- Ningún elemento fijo debe tapar el foco: `scroll-margin` suficiente en
  controles y cabeceras.

## 8. Densidad y espaciado

- Escala de 4 px: `space-1`…`space-24`.
- En móvil, secciones con `padding-block: 48–64 px`; en desktop, `80–96 px`.
- El panel usa `padding: 20–24 px`; en móvil, 16 px.
- No se reduce el espaciado para «meter más»: si no cabe, se apila o se usa
  scroll interno.

## 9. Imágenes y medios

- Stage 4:5, `object-fit: contain` para el sujeto y `cover` para el fondo.
- El checkerboard es solo preview; nunca se exporta.
- El retrato del prototipo es SVG con `role="img"` y nombre accesible. En F05 se
  sustituye por fotografía con licencia y `alt` significativo.
- Los fondos de biblioteca muestran licencia y atribución visibles.

## 10. Verificación

```bash
pnpm design:check:prototype
```

Cubre:

- 17 estados × 320×640, 768×1024 y 1440×900, sin scroll horizontal.
- Reflow a 640 px con texto al 200 % en los estados clave.
- Un único bloque de panel visible por estado (excepto landing/invalid/privacy).
- Estructura accesible, diálogos, focus trap del sheet, tabs y reduced motion.

Validación con usuarios: confirmada el 2026-12-12. Siguen pendientes las pruebas
técnicas de plataforma:

- Matriz real de navegadores (Safari/iOS, Firefox, Chrome Android).
- Prueba con lectores de pantalla (VoiceOver, NVDA).
- Zoom 200 % y 320 px en dispositivos físicos.

## 11. Límites conocidos

- El prototipo usa un viewport de escritorio emulado; no reproduce la barra de
  Safari iOS ni el teclado virtual.
- La tipografía Inter puede no estar instalada; el fallback del sistema mantiene
  el layout, pero las métricas exactas pueden variar.
- El bottom sheet usa `dvh`; navegadores antiguos sin `dvh` caen a `vh` y pueden
  dejar una franja, aceptable para F04.
- La validación con 5 usuarios y la aprobación final quedaron confirmadas el
  2026-12-12 y se registran en `USABILITY_TEST_KIT.md` y `HEURISTIC_REVIEW.md`.
