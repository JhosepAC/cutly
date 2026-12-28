# Máquina de estados del workspace — F05/F06

> **Estado:** implementada y finalizada el 2026-12-12 (F05); extendida en F06 el
> 2026-12-14 y en F10–F13 (composición, exportación, estados y recuperación).
> **Código:** `apps/web/src/lib/state/machine.ts`, `store.ts`,
> `error-messages.ts` y `announcements.ts`.
> **UI de referencia:** `apps/web/src/components/workspace/`.
> **Alcance:** la carga, la validación y la normalización son **reales** (F06);
> la composición en canvas es **real y local** (F10); la exportación PNG/JPG/WebP
> es **real y local** con estados `exporting`/`exported` (F12); F13 añade
> comparación accesible, vista local de transparencia, errores con código,
> offline no bloqueante y advertencia de cambios sin exportar. El recorte del
> sujeto sigue siendo una **máscara simulada** y así se etiqueta. Ver
> `UPLOAD_VALIDATION.md`, `F12_EXPORTACION.md` y `F13_ESTADOS_RECUPERACION.md`.

## 1. Por qué una máquina explícita

El workspace no es una sucesión de booleanos. Un archivo puede estar validándose,
listo, procesándose, comparándose o exportándose, y cada estado tiene acciones
distintas y datos asociados. La máquina evita combinaciones imposibles
(`processing` sin imagen, `exported` sin composición) y deja una única fuente de
verdad para F06–F13.

- **Tipo:** unión discriminada por `status`.
- **Transición:** función pura `transition(state, event)`.
- **Store:** `createWorkspaceStore` con `subscribe`/`getSnapshot`/`dispatch`.
- **React:** `useSyncExternalStore`, sin librería externa de estado.
- **Errores:** una transición no permitida lanza `InvalidTransitionError`; el
  store la registra en `lastRejected` y devuelve `false` en lugar de corromper el
  estado.

## 2. Estados

| `status`      | Datos que conserva                         | Propósito                                                     |
| ------------- | ------------------------------------------ | ------------------------------------------------------------- |
| `idle`        | —                                          | Punto de entrada; elegir imagen.                              |
| `validating`  | `file { name, bytes }`                     | Lectura, validación y normalización reales.                   |
| `invalid`     | `file`, `reason`                           | Rechazo accionable con motivo estable.                        |
| `ready`       | `image: SourceImage`                       | Imagen validada, orientada y normalizada.                     |
| `processing`  | `image`, `stage`, `longRunning`            | Progreso por 5 etapas, sin porcentajes.                       |
| `result`      | `image`, `background`, `dirty`             | Recorte disponible con transparencia.                         |
| `editing`     | `image`, `background`, `dirty`             | Selección de fondo y ajustes.                                 |
| `comparing`   | `image`, `background`, `dirty`             | Antes/después sin alterar la composición.                     |
| `exporting`   | `image`, `background`, `dirty`, `progress` | Exportación local con progreso real (F12).                    |
| `exported`    | `image`, `background`, `dirty`             | Descarga completada; el editor sigue disponible.              |
| `error`       | `image`, `error { code, requestId }`       | Fallo recuperable; se conserva la imagen.                     |
| `rateLimited` | `image`, `retryAt`                         | Límite temporal con cuenta atrás.                             |
| `offline`     | `returnTo: OnlineState`                    | Pausa transversal no bloqueante; restaura el estado anterior. |
| `unsaved`     | `returnTo: OnlineState`                    | Confirmación antes de perder cambios.                         |

`OnlineState` es la unión de todos los estados salvo `offline` y `unsaved`.
`ProcessErrorCode = processing_failed | timeout | server_error | network`;
`visibleState(state)` desenvuelve `offline`/`unsaved` para la UI y
`hasUnsavedChanges(state)` responde sobre el estado visible (incluido
`offline`). En `offline` los eventos locales de edición/exportación se delegan
en `returnTo` y se reenvuelven en `offline`; solo `idle`/`unsaved` desenvuelven
la pausa.

**Datos de imagen.** `PendingImage` es solo `{ name, bytes }` porque el archivo
todavía no se ha leído. `SourceImage` añade `id`, dimensiones ya orientadas,
`previewUrl`, `inferenceBytes`, `inferenceType` y las dimensiones de inferencia.
Los motivos de rechazo (`InvalidReason`) son estables:
`format | svg | heic | animated | size | pixels | dimensions | damaged`.

## 3. Eventos

| Evento                 | Efecto                                                                 |
| ---------------------- | ---------------------------------------------------------------------- |
| `select_file`          | Entra en `validating` desde idle/invalid/ready/error/límite/exported.  |
| `validation_ok`        | `validating → ready`.                                                  |
| `validation_failed`    | `validating → invalid` con motivo.                                     |
| `start_processing`     | `ready → processing` en la etapa `checking`.                           |
| `processing_stage`     | Avanza la etapa actual.                                                |
| `processing_slow`      | Marca `longRunning` sin bloquear.                                      |
| `processing_succeeded` | `processing → result` con fondo transparente.                          |
| `processing_cancelled` | `processing → ready` conservando la imagen.                            |
| `processing_failed`    | `processing → error` con `requestId` y `code?` (`ProcessErrorCode`).   |
| `rate_limited`         | `processing → rateLimited` con `retryAt`.                              |
| `retry`                | `error`/`rateLimited → processing` conservando la imagen.              |
| `edit`                 | `result`/`exported → editing`.                                         |
| `compare`              | `result`/`editing → comparing`.                                        |
| `back_to_edit`         | `comparing → editing`.                                                 |
| `set_background`       | `result`/`editing → editing` con `dirty: true`.                        |
| `open_export`          | `result`/`editing`/`exported → exporting` con progreso 0.              |
| `export_progress`      | Ajusta y acota el progreso a 0–100.                                    |
| `export_succeeded`     | `exporting → exported` con `dirty: false`.                             |
| `export_cancelled`     | `exporting → editing`.                                                 |
| `request_new_image`    | Sale a `idle` o a `unsaved` si la composición tiene cambios.           |
| `confirm_leave`        | `unsaved → idle`.                                                      |
| `cancel_leave`         | `unsaved → returnTo`.                                                  |
| `go_offline`           | Guarda el estado actual en `returnTo`; los eventos locales se delegan. |
| `go_online`            | Restaura `returnTo`.                                                   |
| `reset`                | Vuelve a `idle` desde cualquier estado.                                |

## 4. Reglas de transición

1. **Nada de callejones sin salida.** Todo estado con imagen ofrece reintentar,
   cambiar de imagen o volver al inicio; `offline` y `unsaved` siempre permiten
   volver.
2. **La imagen se conserva.** Cancelar un proceso, fallar o perder la red no
   obliga a volver a subirla.
3. **Los cambios se protegen.** `request_new_image` abre `unsaved` cuando hay
   `dirty: true`; la acción segura («Seguir editando») es la primaria.
4. **La exportación no destruye el editor.** `exported` mantiene la composición.
5. **Transiciones inválidas = error explícito.** Se prueban todas en
   `machine.test.ts`; el store no cambia de estado y anota el intento.
6. **La UI no decide transiciones.** Envía eventos; la máquina valida.
7. **Offline no bloquea.** `offline` delega edición/exportación en `returnTo`
   (reenvolviendo en `offline`), conserva `hasUnsavedChanges` y congela las
   etapas de procesamiento; un evento inválido lanza `InvalidTransitionError`
   con `from: "offline"`.
8. **Errores con código estable.** `ProcessErrorCode` normaliza fallos HTTP y
   códigos BFF/IA (`error-messages.ts`) para copy, reintento y detalles técnicos
   (código y `requestId`).

## 5. Store

```ts
const store = createWorkspaceStore();
store.subscribe(listener);
store.getSnapshot(); // { state, revision, lastRejected }
store.dispatch({ type: "start_processing" }); // true | false
store.reset();
```

`useWorkspace()` devuelve el snapshot estable con `useSyncExternalStore`. El
singleton se usa en la demo; F06 puede crear un store por sesión sin tocar la
máquina.

## 6. Carga real de F06

| Paso          | Comportamiento                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Entrada       | Selector, arrastre, `Ctrl/Cmd+V` global y archivo guardado por la landing.                                                       |
| Lectura       | `FileReader` con progreso real; cancelable con `AbortSignal`.                                                                    |
| Validación    | Magic bytes, animación, MIME declarado, tamaño, píxeles, dimensiones y decodificación.                                           |
| Normalización | EXIF 1–8, preview ≤1600 px y copia de inferencia ≤2048 px y ≤4 MiB.                                                              |
| Aviso         | La preview es real; el recorte con IA sigue simulado; composición (F10) y exportación (F12) son reales y locales.                |
| Limpieza      | Reemplazo, reset y desmontaje abortan y liberan object URLs vía `assets.ts`.                                                     |
| Diagnóstico   | «Herramientas de demo»: reiniciar, offline, forzar error genérico, timeout, 5xx, fallo de red y límite (20 s), más assets vivos. |

La demo se identifica con las etiquetas **F06/F10/F12/F13** y el pie indica que
el recorte del sujeto sigue siendo simulado. Ya no existen botones de imágenes de
muestra: toda imagen entra por el pipeline real. «Forzar timeout» (504),
«Forzar error 5xx» (503) y «Forzar límite (20 s)» (429) pasan por
`processFailureFromHttpStatus`; «Forzar error» usa `processing_failed` y
«Forzar fallo de red» usa `network`.

## 7. Configuración y flags

`/api/v1/config` devuelve el contrato de `openapi/cutly-api.v1.yaml`:
límites, formatos, `features`, sesión y timeouts. `useAppConfig` valida la
respuesta con zod y cae a `defaultAppConfig` si falla. Los límites alimentan la
validación real de F06. El único flag que cambia la UI es `aiBackgrounds`;
`managedFallback` e `idempotency` se muestran en el diagnóstico de la demo.

## 8. Pruebas

- `machine.test.ts`: transiciones válidas, inválidas, delegación offline,
  errores con código, `visibleState`, `hasUnsavedChanges` y etapas.
- `error-messages.test.ts` / `announcements.test.ts`: copy y mapeos HTTP/BFF;
  anuncios por estado, sin `%` y sin reanunciar `export_progress`.
- `store.test.ts`: suscripción, revisión, rechazo y reset.
- `workspace.test.tsx`: flujo completo con timers, error, límite (incluido
  reintento tras cuenta atrás), offline editable/exportable y congelado,
  comparación con foco/teclado, transparencia local, exportación, `beforeunload`,
  diálogo de cambios, toasts, `aria-live`, carga real y limpieza de assets.
- `workspace-panel.test.tsx`: todos los estados, 4 códigos de error, copy de
  429, vacío, fondos, dropzone, reemplazo, slider y transparencia.
- `dropzone.test.tsx` / `image-picker-button.test.tsx`: selector, arrastre y
  accesibilidad de los controles de archivo.
- `e2e/upload.spec.ts`: selector, drag & drop, pegado, SVG, >15 MB, EXIF 6,
  20 ciclos sin assets vivos y axe con imagen cargada.
- `e2e/shell.spec.ts`: smoke del flujo completo y herramientas de demo.
- `e2e/a11y.spec.ts`: axe WCAG 2.1 A/AA en landing, workspace, privacidad,
  offline y 404.
- `e2e/export.spec.ts`: exportación PNG/JPG/WebP, cabeceras y píxeles, sin
  metadatos, error/reintento, límite Safari/iOS simulado, axe, móvil y
  rendimiento/memoria.
- `e2e/states.spec.ts`: errores (timeout/5xx/red/genérico)+reintento, 429 y
  archivo inválido, transparencia con alpha real, auditoría `aria-live`/axe/
  teclado en comparación, `beforeunload`+diálogo, offline no bloqueante y
  regresión visual determinista con capturas adjuntas.

## 9. Fuera de alcance / pendiente (F07+)

- Consumir el endpoint real de recorte con IA (el sujeto sigue simulado).
- Fallback de composición en servidor para alta resolución (F14).
- Persistir el workspace entre recargas.
- Perfilado de heap en dispositivos reales (Safari iOS, Chrome Android);
  los límites se simulan en tests hasta F16/CI multi-navegador.

Añadir un estado o evento exige: actualizar este documento, la máquina, sus tests
y la UI que lo alcanza. Los estados no se añaden solo en el componente.
