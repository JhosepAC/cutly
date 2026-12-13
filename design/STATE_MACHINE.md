# Máquina de estados del workspace — F05

> **Estado:** implementada y finalizada el 2026-12-12.
> **Código:** `apps/web/src/lib/state/machine.ts`, `store.ts`.
> **UI de referencia:** `apps/web/src/components/workspace/`.
> **Alcance:** F05 usa **mocks explícitos**. No hay IA, validación real de archivos
> ni composición de imagen.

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

| `status`      | Datos que conserva                         | Propósito                                        |
| ------------- | ------------------------------------------ | ------------------------------------------------ |
| `idle`        | —                                          | Punto de entrada; elegir imagen demo.            |
| `validating`  | `image`                                    | Comprobación simulada del archivo.               |
| `invalid`     | `image`, `reason`                          | Error accionable de formato, peso o archivo.     |
| `ready`       | `image`                                    | Imagen lista para quitar el fondo.               |
| `processing`  | `image`, `stage`, `longRunning`            | Progreso por 5 etapas, sin porcentajes.          |
| `result`      | `image`, `background`, `dirty`             | Recorte disponible con transparencia.            |
| `editing`     | `image`, `background`, `dirty`             | Selección de fondo y ajustes.                    |
| `comparing`   | `image`, `background`, `dirty`             | Antes/después sin alterar la composición.        |
| `exporting`   | `image`, `background`, `dirty`, `progress` | Exportación simulada con progreso.               |
| `exported`    | `image`, `background`, `dirty`             | Descarga completada; el editor sigue disponible. |
| `error`       | `image`, `error { code, requestId }`       | Fallo recuperable; se conserva la imagen.        |
| `rateLimited` | `image`, `retryAt`                         | Límite temporal con cuenta atrás.                |
| `offline`     | `returnTo: OnlineState`                    | Pausa transversal; restaura el estado anterior.  |
| `unsaved`     | `returnTo: OnlineState`                    | Confirmación antes de perder cambios.            |

`OnlineState` es la unión de todos los estados salvo `offline` y `unsaved`.

## 3. Eventos

| Evento                 | Efecto                                                       |
| ---------------------- | ------------------------------------------------------------ |
| `select_file`          | Entra en `validating` desde idle/invalid/ready/error/límite. |
| `validation_ok`        | `validating → ready`.                                        |
| `validation_failed`    | `validating → invalid` con motivo.                           |
| `start_processing`     | `ready → processing` en la etapa `checking`.                 |
| `processing_stage`     | Avanza la etapa actual.                                      |
| `processing_slow`      | Marca `longRunning` sin bloquear.                            |
| `processing_succeeded` | `processing → result` con fondo transparente.                |
| `processing_cancelled` | `processing → ready` conservando la imagen.                  |
| `processing_failed`    | `processing → error` con `requestId`.                        |
| `rate_limited`         | `processing → rateLimited` con `retryAt`.                    |
| `retry`                | `error`/`rateLimited → processing`.                          |
| `edit`                 | `result`/`exported → editing`.                               |
| `compare`              | `result`/`editing → comparing`.                              |
| `back_to_edit`         | `comparing → editing`.                                       |
| `set_background`       | `result`/`editing → editing` con `dirty: true`.              |
| `open_export`          | `result`/`editing`/`exported → exporting` con progreso 0.    |
| `export_progress`      | Ajusta y acota el progreso a 0–100.                          |
| `export_succeeded`     | `exporting → exported` con `dirty: false`.                   |
| `export_cancelled`     | `exporting → editing`.                                       |
| `request_new_image`    | Sale a `idle` o a `unsaved` si la composición tiene cambios. |
| `confirm_leave`        | `unsaved → idle`.                                            |
| `cancel_leave`         | `unsaved → returnTo`.                                        |
| `go_offline`           | Guarda el estado actual en `returnTo`.                       |
| `go_online`            | Restaura `returnTo`.                                         |
| `reset`                | Vuelve a `idle` desde cualquier estado.                      |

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

## 6. Mocks de F05

| Mock            | Comportamiento                                             |
| --------------- | ---------------------------------------------------------- |
| `mock-portrait` | Validación correcta; resultado con transparencia.          |
| `mock-invalid`  | Falla la validación por formato.                           |
| `mock-large`    | Falla la validación por peso (18 MB).                      |
| Proceso         | 5 etapas de 650 ms; aviso de lentitud a los 12 s.          |
| Exportación     | Progreso de 10 en 10 cada 180 ms.                          |
| Error / límite  | Botones en «Herramientas de demo»; nunca en producto.      |
| Fondos          | Color, degradado, biblioteca, IA simulada y transparencia. |

La demo se identifica con la etiqueta **Demo F05** y el panel de herramientas
indica que no forma parte del producto.

## 7. Configuración y flags

`/api/v1/config` devuelve el contrato de `openapi/cutly-api.v1.yaml`:
límites, formatos, `features`, sesión y timeouts. `useAppConfig` valida la
respuesta con zod y cae a `defaultAppConfig` si falla. El único flag que cambia
la UI en F05 es `aiBackgrounds`; `managedFallback` e `idempotency` se muestran en
el diagnóstico de la demo.

## 8. Pruebas

- `machine.test.ts`: transiciones válidas, inválidas y helpers.
- `store.test.ts`: suscripción, revisión, rechazo y reset.
- `workspace.test.tsx`: flujo completo con timers, error, límite, offline,
  comparación, exportación y diálogo de cambios.
- `workspace-panel.test.tsx`: todos los estados y los fondos.
- `e2e/shell.spec.ts`: smoke del flujo con mocks.
- `e2e/a11y.spec.ts`: axe WCAG 2.1 A/AA en landing, workspace, privacidad,
  offline y 404.

## 9. Fuera de alcance (F06+)

- Leer archivos reales, validar MIME/peso, EXIF, preview y downscale.
- Llamar al BFF o al servicio de IA.
- Componer o exportar una imagen real.
- Persistir el workspace entre recargas.
- Historial de deshacer/rehacer y tabs completos del editor.

Añadir un estado o evento exige: actualizar este documento, la máquina, sus tests
y la UI que lo alcanza. Los estados no se añaden solo en el componente.
