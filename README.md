# Cutly

Aplicación web anónima para eliminar el fondo de imágenes con IA y reemplazarlo
por colores, degradados, imágenes de una biblioteca, imágenes propias o fondos
generados por IA.

> **Estado: F00–F16 finalizadas.** El monorepo, la calidad de código, los tests,
> el CI, la protección de `main`, el design system, el shell de aplicación, la
> carga de imágenes, el BFF, el motor de eliminación de fondos con IA, el
> refinado de alpha/despill, el editor de fondos y composición en canvas, los
> fondos opcionales generados por IA, la exportación local PNG/JPG/WebP, la
> comparación, estados y recuperación de errores, el rendimiento, memoria y
> alta resolución, la seguridad, privacidad y antiabuso y la accesibilidad y
> compatibilidad entre navegadores están listos. En `/app` la
> selección, la
> validación por magic bytes, la orientación EXIF, la preview y el downscale son
> **reales y locales**; el BFF expone sesión anónima, CSRF, límites y proxy de
> IA; el servicio de IA ejecuta `rembg`/ONNX Runtime con workers en procesos
> separados, límites, timeout duro, métricas, errores estables y refinado de
> bordes con fallback a máscara base; el editor de fondos (color, degradado,
> biblioteca curada e imagen propia), el encuadre, el histórico undo/redo, la
> comparación y la experiencia móvil funcionan en canvas de forma local (F10).
> Los fondos generados por IA (F11) son opcionales: viven tras el feature flag
> `FEATURE_AI_BACKGROUNDS` (off por defecto), usan un proveedor local
> determinista con moderación, presupuesto y divulgación, y caen a un fondo
> estático si fallan. La exportación (F12) es **real y 100 % local**: PNG con
> alpha, JPG aplanado sobre fondo o blanco, WebP opcional, tamaños Original /
> 2048 px / Alta (16 MP), calidad 70–100, nombre seguro, sin EXIF/XMP y
> reducción automática ante límites de canvas Safari/iOS. F13 refuerza la
> comparación antes/después accesible, la vista de transparencia local, el
> progreso por etapas sin porcentajes inventados, el mapeo de errores con
> reintento, el modo sin conexión no bloqueante, la advertencia de cambios sin
> exportar y los anuncios `aria-live`/toasts. F14 carga el editor en diferido
> (el JS inicial de `/app` baja de 244,6 a 178,7 KB gzip), añade refinado guiado
> 4096 en Web Worker con despill y fallback al hilo principal, libera
> capas/canvas/bitmaps tras cada exportación y reemplazo, dota al servicio de IA
> de una cola de admisión FIFO acotada con rechazo controlado `503` +
> `Retry-After` y métricas, y fija presupuestos de bundle, Web Vitals lab,
> export 4096, load/soak de IA y soak de navegador en CI. F15 añade CSP con
> nonce por petición y cabeceras completas, validación de contenedores completos
> y multipart acotado en memoria, bloqueo progresivo con IP validada/hasheada,
> redacción recursiva de logs, contenedores endurecidos, auditorías bloqueantes,
> Trivy/SBOM y ZAP baseline en CI, y publica `/privacidad` y `/terminos`; la
> ejecución real de ZAP/Trivy/SBOM queda como artefacto del primer run CI (en
> local no hay Docker daemon ni Java). F16 refuerza teclado, foco, objetivos
> táctiles de 44 px, alternativa textual del canvas, reflujo a 320 px y zoom
> 200 %, movimiento reducido y aviso sin JavaScript; añade axe WCAG 2.2 AA en
> estados clave, pruebas E2E de accesibilidad y compatibilidad en Chromium,
> Firefox, WebKit, Pixel 7 e iPhone 14 emulados (CI instala los tres motores),
> y publica la declaración `/accesibilidad` (estado «parcialmente conforme»:
> faltan auditorías manuales con lectores de pantalla reales y dispositivos
> físicos). La UI todavía no consume el endpoint real de recorte.

## Alcance del producto

- Uso anónimo: sin registro, login, perfiles ni suscripciones.
- Flujo principal: subir → validar → quitar fondo → editar fondo → exportar.
- Fondos: color sólido, degradado, biblioteca curada, imagen propia y fondo
  generado por IA opcional (feature flag off por defecto, proveedor local
  determinista, moderación, consentimiento, tope de costo y divulgación).
- Editor en canvas local: escala/posición/encuadre, checkerboard visual, zoom,
  comparación antes/después, undo/redo y atajos de teclado.
- Exportación local PNG (alpha), JPG (aplanado sobre fondo o blanco) y WebP
  opcional; tamaños Original / 2048 px / Alta (16 MP) con límites de 4096 px
  de lado mayor y 16 MP, calidad 70–100, nombre seguro y sin metadatos
  EXIF/XMP.
- Sin base de datos para el flujo principal y sin persistencia de imágenes por
  defecto.

## Estructura

```text
apps/web/          Next.js (App Router) + BFF (sesión, CSRF, límites, proxy IA)
services/ai/       FastAPI + motor rembg/ONNX Runtime (workers, métricas, Docker)
openapi/           Contratos OpenAPI 3.1 versionados (web y servicio IA)
benchmarks/f01/    Arnés reproducible del benchmark de IA
benchmarks/f09/    Set dorado, regresión visual y evaluación de refinado F09
scripts/           Utilidades de repositorio (contratos, presupuesto de bundles, load test IA)
docs/              Documentación de ingeniería (no versionada)
ROADMAP.md         Plan maestro (versionado)
```

## Stack

- **Web/BFF:** Next.js 16 (App Router), React 19, TypeScript estricto, Tailwind CSS 4.
- **IA:** Python 3.12, FastAPI, `rembg 2.0.88`/ONNX Runtime 1.32.0. Baseline
  `isnet-general-use` (Apache-2.0) verificado por SHA-256; `u2net` disponible
  como modelo alternativo configurable; BiRefNet-lite solo en ≥16 GB/GPU.
- **Composición/exportación:** Canvas API + Web Worker en el navegador.
- **Monorepo:** pnpm 12 + Turborepo 2.
- **Calidad:** ESLint, Prettier, Vitest, Testing Library, Playwright, Ruff, mypy,
  pytest.
- **Entrega:** Trunk Based Development, Conventional Commits, GitHub Actions.

Las decisiones y sus alternativas están en `docs/architecture/` y
`docs/decisions/`.

## Requisitos

| Herramienta | Versión        | Notas                                     |
| ----------- | -------------- | ----------------------------------------- |
| Node.js     | 24 LTS         | Fijada en `.nvmrc` y `engines`.           |
| pnpm        | 12.14.0        | Activada con `corepack enable`.           |
| Python      | 3.12           | Gestionada por `uv`; no uses 3.14.        |
| uv          | ≥0.13          | Entornos y dependencias de `services/ai`. |
| Docker      | ≥29 (opcional) | Solo para `docker compose`.               |

## Puesta en marcha

```bash
corepack enable
pnpm install
uv sync --directory services/ai
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
```

El `.env` de la raíz es la fuente única de configuración local: la web lo carga
al arrancar (sin sobrescribir variables ya definidas) y el servicio de IA lo lee
junto a su propio `services/ai/.env`, que tiene prioridad si existe.

Para el recorte real en local (`CUTLY_AI_PROVIDER=local`, valor por defecto) el
servicio de IA necesita los pesos aprobados en F01. `rembg` los busca en
`$CUTLY_AI_REMBG_HOME/models/isnet-general-use/isnet-general-use.onnx` (por
defecto `~/.rembg/models/isnet-general-use/isnet-general-use.onnx`) y el
adaptador valida su SHA-256 antes de cargarlos. En Docker el modelo va horneado
en la imagen durante el build y no hace falta descargarlo en el host. Sin pesos,
usa `CUTLY_AI_PROVIDER=fake` solo para desarrollo o ejecuta un servidor de
inferencia gestionado.

Arranque en local (dos terminales):

```bash
pnpm dev                    # web en http://localhost:3000
pnpm ai:run                 # IA en http://localhost:8000
```

Comprobaciones:

```bash
curl http://localhost:3000/api/v1/health
curl http://localhost:8000/health
curl http://localhost:8000/ready
```

`/ready` devuelve `503` hasta que el modelo está cargado y hay un slot libre.
Para el arranque por defecto el servicio de IA escucha en el puerto 8000
(`CUTLY_AI_SERVICE_TOKEN` es obligatorio para la API interna; `/health`, `/ready`
y `/metrics` son operativos).

## Comandos

| Comando                               | Qué hace                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                            | Arranca el workspace en modo desarrollo.                                                               |
| `pnpm build`                          | Build de producción (Turborepo).                                                                       |
| `pnpm lint`                           | ESLint en la web.                                                                                      |
| `pnpm typecheck`                      | `next typegen` + TypeScript estricto.                                                                  |
| `pnpm test`                           | Vitest + cobertura (umbrales en config).                                                               |
| `pnpm test:e2e`                       | Playwright 5 proyectos: Chromium (suite completa) y `@compat` en Firefox, WebKit, Pixel 7 e iPhone 14. |
| `pnpm format` / `pnpm format:check`   | Prettier.                                                                                              |
| `pnpm ai:lint`                        | Ruff.                                                                                                  |
| `pnpm ai:typecheck`                   | mypy estricto.                                                                                         |
| `pnpm ai:test`                        | pytest con cobertura.                                                                                  |
| `pnpm perf:bundle`                    | Presupuesto de bundles gzip (tras `build`).                                                            |
| `pnpm ai:load`                        | Load test 50 concurrentes + soak IA (100 ciclos).                                                      |
| `pnpm validate:openapi`               | Valida ambos contratos OpenAPI.                                                                        |
| `pnpm design:check`                   | Tokens (42/42 AA) y prototipo F04.                                                                     |
| `pnpm design:check:tokens`            | Contraste WCAG de los tokens.                                                                          |
| `pnpm design:check:prototype`         | 17 estados, responsive, teclado y a11y.                                                                |
| `pnpm verify`                         | Formato, tokens, lint, tipos, tests y build.                                                           |
| `pnpm docker:up` / `pnpm docker:down` | Levanta/para el stack de Compose.                                                                      |

## Docker Compose

```bash
docker compose up --build          # web + IA
docker compose --profile redis up  # añade Redis (opcional)
```

Endurecimiento F15:

- **Web:** imagen multi-stage con usuario `nextjs` no-root,
  `NEXT_TELEMETRY_DISABLED=1`, `HOME=/tmp` y `HEALTHCHECK` contra
  `/api/v1/health`. En Compose: `read_only`, `tmpfs /tmp` de 64 MB,
  `cap_drop: ALL`, `no-new-privileges` y redes `edge` (público) + `backend`
  (interna).
- **IA:** imagen multi-stage que descarga `isnet-general-use`, verifica SHA-256
  y lo hornea en `/opt/rembg`; usuario no-root `cutly` (uid 10001), read-only,
  `cap_drop: ALL`, `no-new-privileges`, `tmpfs /tmp` 128 MB. En Compose solo está
  en la red interna `backend` (sin salida a Internet) y publica el puerto 8000
  solo en loopback `127.0.0.1` para depuración local. En producción no se expone.
- **Redis (opcional):** usuario `999:999`, read-only, `tmpfs /data` 32 MB,
  `cap_drop: ALL`, `no-new-privileges`, solo loopback y red `backend`.
- **CI:** `ai-image` y `web-image` construyen la imagen, escanean HIGH/CRITICAL
  con Trivy (`--ignore-unfixed`), generan SBOM CycloneDX (`ai-sbom`/`web-sbom`)
  y comprueban non-root/read-only (web además arranca y responde
  `/api/v1/health`). Sin Docker local, la evidencia es el primer run CI.

## Fondos generados por IA (F11, opcional)

- **Feature flag / kill switch:** `FEATURE_AI_BACKGROUNDS=false` por defecto en
  la web (se evalúa en cada petición, sin deploy). El servicio de IA añade
  `CUTLY_AI_BACKGROUNDS_ENABLED=true` como segundo kill switch. Con el flag off
  la pestaña "IA" no aparece y `POST /api/v1/ai-backgrounds` responde
  `403 FEATURE_DISABLED`. Con el flag on se muestran presets, campo de prompt
  (3–300 caracteres), estilos (`photo`, `illustration`, `minimal`, `abstract`),
  relaciones de aspecto (`1:1`, `4:3`, `3:4`, `16:9`, `9:16`, `4:5`) y aviso de
  privacidad/consentimiento.
- **Proveedor por defecto:** `local` determinista con PIL + numpy (hash de
  prompt/estilo/aspecto, costo real 0, sin red ni pesos externos). Queda un
  adaptador `managed` opcional para evaluación futura, no habilitado hasta
  revisión legal/DPA en F15.
- **Contrato:** `POST /api/v1/ai-backgrounds` (JSON con `prompt`, `style`,
  `aspectRatio`, `consent: true`; cuerpo ≤ 4 KiB) llama internamente a
  `POST /v1/ai-backgrounds` y devuelve `200 image/png` síncrono con cabeceras
  `X-Cutly-AI-Disclosure: generated-by-ai`, `X-Cutly-AI-Origin: generated`,
  `X-Cutly-AI-Provider`, `X-Cutly-AI-Model`, `X-Cutly-AI-Model-Version`,
  `X-Cutly-AI-Cost-Usd`, `X-Cutly-AI-Moderated: true`,
  `X-Cutly-AI-Budget-Limit-Usd`, `X-Cutly-AI-Budget-Remaining-Usd` y
  `X-Cutly-Output-Width/Height`. El prompt y la imagen no se registran ni
  persisten; el fondo se aplica como object URL local en el navegador.
- **Moderación y costo:** moderación determinista duplicada (BFF + servicio IA)
  con categorías `injection`, `privacy`, `safety` y `format`; rechazo
  `422 PROMPT_REJECTED` sin ecoar el prompt. Presupuesto en memoria con reserva
  conservadora de 0,005 USD por intento, tope de 0,02 USD por sesión (4
  intentos) y 0,05 USD por IP (10 intentos) en 24 h; exceso
  `429 BUDGET_EXCEEDED` con `Retry-After`. Rate limit con buckets propios
  `ai-session`/`ai-ip`.
- **Fallback:** ante error del proveedor, timeout, salida inválida, moderación o
  tope de costo, la UI no aplica nada y ofrece el fondo estático "Papel".
- **Limitaciones:** el generador local es procedimental (degradados/formas)
  y no fotorrealista ni semántico; la moderación por patrones puede tener
  falsos positivos/negativos; los límites en memoria son aproximados entre
  instancias. Detalle local en `docs/product/AI_BACKGROUND_POLICY.md`,
  `docs/decisions/ADR-0010-ai-backgrounds-optional.md` y
  `docs/operations/AI_RUNBOOK.md`.

## Exportación y descarga (F12)

- **100 % local:** la composición 4:5 se redibuja en `OffscreenCanvas` (fallback
  `<canvas>`) y se descarga con `<a download>`; no hay endpoint de servidor ni
  se suben imágenes o fondos.
- **Formatos:** PNG con alpha (sin pérdida), JPG aplanado sobre el fondo
  elegido o blanco `#ffffff` si es transparente, y WebP opcional con validación
  de MIME y error accionable si el navegador no lo codifica.
- **Tamaños y calidad:** `Original`, `2048 px` (1638×2048) y `Alta (16 MP)`
  (16 MP acotado a 4096 → 3276×4096), con lado mayor ≤4096 px y área ≤16 MP;
  la UI muestra las dimensiones reales y nunca promete «4096 px». Calidad
  70–100 (default 90) solo para JPG/WebP.
- **Nombre y metadatos:** `cutly-YYYYMMDD-HHmmss-<shortid>.<ext>` (UTC, sin el
  nombre original), sin EXIF/XMP e ICC (sRGB).
- **Resiliencia:** reintentos automáticos con escalas `[1, 0,75, 0,5, 0,35]`
  ante límites de canvas Safari/iOS o fallos del codificador; la UI avisa si el
  archivo se reduce, ofrece «Reintentar»/«Usar 2048 px» y evita descargar
  archivos corruptos. Cancelación con `AbortSignal`, progreso real y object URLs
  revocadas tras la descarga.
- **UI:** diálogo accesible desde panel, barra móvil o `Ctrl/Cmd+E` (formato,
  tamaño, calidad, resumen de dimensiones/peso/transparencia, aviso de
  metadatos), estado «Descargado» con nombre/tamaño/formato y acción «Nueva
  imagen»; axe WCAG 2.1 A/AA sin violaciones y targets ≥44 px en móvil.
- **Límites:** sin dispositivos Safari/iOS reales en local; F16 añade matriz
  emulada con Playwright (WebKit, iPhone 14, Pixel 7, Firefox) y pruebas de
  exportación en `@compat`, pero los dispositivos físicos siguen pendientes. La
  alta resolución se resuelve en F14 en el cliente (máscara escalada + refinado
  guiado en Worker), sin fallback de composición en servidor.
- Detalle local en `docs/design/F12_EXPORTACION.md` y
  `docs/architecture/IMAGE_PROCESSING.md`.

## Comparación, estados y recuperación (F13)

- **Comparación accesible:** al entrar el foco va al tirador (`#compare-range`);
  `aria-valuetext` exacto (`"50 %"`), `<output>` sincronizado, etiqueta visible y
  ayuda con `aria-describedby`; teclado con flechas (±1), `PageUp`/`PageDown`
  (±10), `Inicio` 0, `Fin` 100 y `Escape` para volver al editor. La comparación
  no altera la composición ni el historial.
- **Vista de transparencia local:** botón «Ver transparencia»/«Ver fondo» con
  `aria-pressed`, checkerboard y alpha real en el canvas; es solo una vista
  (exportar usa la composición real) y se reinicia al cambiar de imagen o con
  fondo transparente.
- **Progreso por etapas:** 5 etapas (`Comprobando imagen`, `Subiendo la copia`,
  `Quitando el fondo`, `Refinando bordes`, `Listo`) con `aria-current="step"`,
  aviso de proceso lento y cancelación que conserva la imagen. Sin porcentajes
  ni barra de progreso en el procesamiento.
- **Errores y reintento:** `ProcessErrorCode` (`processing_failed`, `timeout`,
  `server_error`, `network`) con copy accionable sin culpar al usuario, mapeo
  desde HTTP (`429`/`408`/`504`/`5xx`) y códigos BFF/IA, alerta con foco en
  «Reintentar», «Cambiar imagen» y detalles técnicos plegados (causa, código y
  referencia). El archivo sigue en memoria: reintentar no vuelve a subirlo.
- **Límite temporal (429):** estado con cuenta atrás real, botón
  «Reintentar en mm:ss» bloqueado hasta 0, «Ya puedes reintentar.» y
  «Cambiar imagen».
- **Sin conexión no bloqueante:** el estado base sigue visible/editable,
  exportable y con las etapas de procesamiento congeladas; banner «Sigues
  dentro. Sin conexión.» + «Reintentar conexión» y toast de reconexión.
- **Cambios sin exportar:** `beforeunload` y el diálogo «¿Salir sin descargar?»
  («Seguir editando» primaria / «Salir sin descargar») cuando hay cambios,
  incluso en `offline`; exportar con éxito limpia la advertencia.
- **Anuncios y toasts:** `#live-region` único (`role="status"`,
  `aria-live="polite"`, `aria-atomic="true"`) que no se remonta; una frase por
  estado visible, progreso por etapas sin `%` y sin reanunciar el progreso de
  exportación. Toasts con `role="status"` que no roban foco.
- **Estados vacíos y demo:** stage vacío con «Aún no hay imagen»; «Herramientas
  de demo» añade «Forzar timeout», «Forzar error 5xx», «Forzar fallo de red» y
  «Forzar límite (20 s)» con el mismo mapeo de fallos.
- **Límites:** los E2E de 429 cubren la salida «Cambiar imagen» y el bloqueo de
  la cuenta atrás (el reintento tras 20 s se prueba en unitarios con timers); la
  regresión visual es determinista y adjunta capturas como artefactos, sin
  baselines binarios.
- Detalle local en `docs/design/F13_ESTADOS_RECUPERACION.md`.

## Rendimiento, memoria y alta resolución (F14)

- **Presupuesto de bundles:** JS inicial gzip ≤200 KB por ruta y chunk diferido
  del editor ≤350 KB. Medido con `pnpm perf:bundle` (gzip nivel 9 sobre HTML
  prerenderizado): `/` 178,5 KB, `/app` 178,7 KB, `/offline` 176,7 KB,
  `/privacidad` 176,7 KB; editor diferido **68,1 KB** (238,0 KB sin comprimir).
  Antes `/app` pesaba 244,6 KB gzip: baja **65,9 KB** al sacar el editor del JS
  inicial.
- **Lazy load:** `workspace-loader.tsx` carga `workspace.tsx` con
  `next/dynamic` (`ssr: false`) y fallback accesible «Cargando editor…». El HTML
  servido de `/` y `/app` no incluye el editor.
- **Refinado guiado 4096 (ADR-0009):** solo con lado mayor >2048 px y sujeto
  dibujable; filtro guiado auto-guiado por la luminancia del sujeto + despill en
  píxeles semitransparentes, por bandas de 256 px con halo (memoria acotada),
  ejecutado en Web Worker con buffer transferible (`refinement.worker.ts`) y
  fallback al hilo principal con lectura fresca si no hay Worker o falla. El
  progreso de exportación marca 35 al refinar; cancelación con `AbortSignal`.
  Coste: 2948×2948 ≈537 ms y 4000×4000 ≈817 ms en la función pura; export E2E
  3276×4096 completo **1,27–1,41 s** (PNG 3,41 MB, 1 worker, Chromium local
  headless; objetivo ≤2 s, guard E2E 2 s local / 5 s CI).
- **Memoria:** `disposeLayerImage` libera canvas/OffscreenCanvas/`ImageBitmap`/
  imagen al reemplazar, cancelar o desmontar capas; el motor libera la capa
  refinada y, con `releaseSurface: true` (lo activa la app), la superficie de
  exportación también tras errores y reintentos.
- **Servicio de IA:** cola FIFO acotada delante del semáforo
  (`CUTLY_AI_QUEUE_MAX_WAIT_SECONDS=2`, `CUTLY_AI_QUEUE_MAX_SIZE=8`; `0`
  desactiva). Si la cola está llena o la espera se agota responde
  `503 RESOURCE_EXHAUSTED` + `Retry-After` (nunca 500); cancelar en espera no
  fuga el slot. Métricas nuevas `cutly_ai_queue_wait_seconds`,
  `cutly_ai_queue_rejections_total{reason}` y `cutly_ai_queue_waiting`.
- **Load test y soak de IA (`pnpm ai:load`):** `scripts/load_test_ai.py` en
  proceso (ASGI real + proveedor determinista con latencia simulada, sin
  ONNX/red) o `--url` contra un servicio vivo. Medido: 50 concurrentes → 9 ×
  `200` + 41 × `503` controlados (0 5xx inesperados, p95 de éxitos 0,28 s);
  soak 100 ciclos → 100 × `200` (p95 0,029 s); RSS 63,1 → 66,0 MB (+2,9 MB,
  umbral 32 MB).
- **E2E de rendimiento (`e2e/performance.spec.ts`, 4 tests en serie):**
  presupuesto de bundles servidos; Web Vitals móviles lab (`/` LCP 168 ms / CLS
  0 / INP 16 ms; `/app` LCP 316 ms / CLS 0 / INP 16 ms); export 4096 con
  refinado en worker (PNG 3276×4096, alpha esquina 0 / centro 255); soak de 100
  ciclos con 0 assets vivos en cada ciclo y heap 4,4 → 6,9 MB (+2,5 MB).
- **CI:** `pnpm perf:bundle` en el job `web`, load/soak IA en el job `ai` y los
  4 E2E F14 dentro de `pnpm test:e2e`.
- **Límites:** las Web Vitals son de laboratorio (Chromium headless móvil
  emulado), no p75 real de campo (pendiente F19/beta); el load test por defecto
  no usa ONNX ni red y la latencia real en VM 2 vCPU/4 GB se revalida en F18
  (R-20); sin Safari/iOS ni dispositivo móvil real; el recorte del sujeto sigue
  simulado.
- Detalle local en
  `docs/design/F14_RENDIMIENTO_MEMORIA_ALTA_RESOLUCION.md`,
  `docs/architecture/IMAGE_PROCESSING.md`, `docs/architecture/AI_ENGINE.md` y
  `docs/operations/AI_RUNBOOK.md`.

## Seguridad, privacidad y antiabuso (F15)

- **Cabeceras y CSP:** CSP con nonce aleatorio por petición en páginas
  (`src/proxy.ts` + layout async que lee `x-nonce`), `strict-dynamic`, sin
  `unsafe-eval` en producción y `upgrade-insecure-requests` solo sobre HTTPS;
  API y errores con CSP default-deny (`default-src 'none'`). HSTS, nosniff,
  Referrer-Policy, Permissions-Policy, COOP/CORP y X-Frame-Options en todas las
  respuestas; el servicio IA añade los mismos controles base. Las páginas son
  dinámicas (`ƒ`) para emitir un nonce distinto por petición.
- **Validación de archivos:** solo PNG/JPEG/WebP; se valida el contenedor
  completo (PNG IEND, JPEG EOI, WebP RIFF exacto) para rechazar polyglots y
  truncados; producto de píxeles con `Number.isSafeInteger`; límites 15 MB
  original, 4 MiB red, 6 MiB IA, 20 MP, 64×64 y 4096 px. Multipart con boundary
  validado y máximo 12 partes; error 413/400 sin reflejar contenido. En IA el
  `MultiPartParser` de Starlette spool-ea en memoria (`spool_max_size >=
max_body_bytes`), sin archivos temporales.
- **Antiabuso:** se mantienen 10/h y 30/día por sesión, 30/h y 100/día por IP,
  buckets IA y presupuesto de fondos IA. Bloqueo progresivo: strike base 60 s,
  máximo 3600 s, decaimiento 1 h, `Retry-After` total acotado a 90 000 s; la IP
  se valida con `node:net.isIP` y las claves se hashean con HMAC-SHA256. Se
  registran `scope`/`violations`/`penaltySeconds` sin IP/sesión en claro.
  WAF/Turnstile **no** se añaden sin evidencia de abuso (D8 cerrada); la
  configuración de Cloudflare y los disparadores quedan documentados para F18.
- **Contenedores y egress:** ver sección Docker Compose; la red `backend` de IA
  y Redis es interna en Compose, y el proveedor local no realiza llamadas
  salientes.
- **Escaneos y SBOM:** `audit` es bloqueante (`pnpm audit --audit-level high` y
  `pip-audit`); `python-multipart` actualizado a 0.0.37; excepción temporal
  documentada para Pillow 13.0.0 (`GHSA-rr9w-vmjp-9cg9`, moderada, sin fix;
  afecta a TIFF modo I/`ImageMath`, no alcanzable en Cutly; TD-17). Los jobs
  `ai-image` y `web-image` ejecutan Trivy HIGH/CRITICAL y generan SBOM
  CycloneDX; `secrets` ejecuta gitleaks y `zap-baseline` ejecuta
  `scripts/zap-baseline.mjs` (baseline; soporta `--mode active` con
  `ZAP_ACTIVE_CONFIRM=1` y allowlist de host).
- **Logs y retención:** redacción recursiva de claves/valores sensibles en web
  (`log.ts`) y Python (`logging_config.py`), incluidas excepciones: nunca
  imágenes, nombres de archivo, IP completa, cookies, tokens ni prompts. Logs de
  aplicación ≤30 días; métricas agregadas sin PII ≤90 días; imágenes solo en
  memoria.
- **Legal/licencias:** `/privacidad` («Qué pasa con tu imagen») y `/terminos`
  («Condiciones para usar Cutly») publicadas y enlazadas en el footer, con
  responsable, contacto `privacidad@cutly.app`, cookies (`cutly_sid`,
  `cutly_csrf`, tema en `localStorage`), retención, derechos y subprocesadores
  (Vercel, Fly.io, Cloudflare). Proveedor externo de IA apagado; cualquier
  activación futura requiere consentimiento, DPA y actualización de la política.
  Revisión de licencias registrada (modelos Apache-2.0/MIT, RMBG y AGPL
  bloqueados, 8 fondos propios CC0-1.0, fuentes de sistema).
- **Verificación local (2026-12-29):** `pnpm verify` en verde; web 74 archivos /
  604 tests (91,84 % stmts / 86,35 % branches / 93,92 % funcs / 92,06 % lines),
  IA 221 passed + 1 skipped (93,12 %), 6 E2E nuevos de seguridad en verde
  (`security.spec.ts`), `pnpm perf:bundle` en verde (`/` 178,5 KB, `/app`
  178,7 KB, `/offline`/`/privacidad`/`/terminos` 176,7 KB; editor 68,7 KB gzip),
  `pnpm validate:openapi` y auditorías locales sin hallazgos altos/críticos.
  En la suite E2E completa en paralelo se observó un flake de timing del test
  F14 de export 4096 bajo carga (pasa 4/4 en aislamiento).
- **Limitaciones:** sin Docker daemon ni Java en local, no se ejecutaron
  localmente ZAP, Trivy ni builds de imagen: la evidencia real son los jobs CI y
  sus artefactos (`zap-report`, `ai-sbom`, `web-sbom`) en el primer run del PR,
  y la remediación de hallazgos ZAP queda pendiente de ese informe. La revisión
  legal es interna y no sustituye asesoría externa; los DPA con proveedores se
  formalizan antes de producción (F18). El rate limit sigue siendo en memoria
  por instancia (TD-03).
- Detalle local en `docs/security/F15_SEGURIDAD_PRIVACIDAD.md` y
  `docs/architecture/SECURITY_ARCHITECTURE.md`.

## Accesibilidad y compatibilidad (F16)

- **Estado:** **parcialmente conforme** con WCAG 2.2 AA. Los flujos principales
  se han diseñado y verificado de forma automatizada y emulada; las auditorías
  manuales con lectores de pantalla reales y los dispositivos físicos siguen
  pendientes y se declaran como limitación en `/accesibilidad`.
- **Teclado y foco:** diálogos con `aria-labelledby` estable (`useId`) y trampa
  de foco que filtra ocultos/`inert`/`aria-hidden`, cierre con `Escape` y
  retorno seguro al disparador; hoja móvil con trampa y atributos ARIA; foco al
  encabezado del panel/diálogo de exportación cuando el control enfocado
  desaparece; `main#contenido` recibe el foco del enlace «Saltar al contenido»;
  `aria-keyshortcuts` en Restablecer/Deshacer/Rehacer.
- **Canvas accesible:** descripción textual de la composición (fondo, máscara
  simulada, IA, encuadre y escala), texto fallback dentro del `<canvas>`,
  `aria-label`/`aria-describedby`, grupos «Antes»/«Después» con nombre accesible
  y atajos declarados en los controles.
- **Objetivos, contraste y foco:** botones/iconos y enlaces de cabecera, footer y
  tema con mínimo 44×44 px; 42/42 pares de tokens AA en claro y oscuro; foco
  visible de alto contraste en todos los interactivos.
- **Reflujo y zoom:** correcciones a 320 px en banners, editor de degradados y
  comparador; tablas de privacidad como regiones desplazables enfocables
  (`role="region"`, `aria-label`, `tabIndex=0`); sin scroll horizontal entre
  320 y 2560 px y texto al 200 % sin pérdida.
- **Movimiento y sin JavaScript:** `prefers-reduced-motion` anula animaciones,
  transiciones y scroll suave; `<noscript>` muestra el aviso «Cutly necesita
  JavaScript» y las páginas informativas siguen disponibles.
- **Declaración de accesibilidad:** ruta `/accesibilidad` en español, enlazada
  desde el footer, con compromiso WCAG 2.2 AA, medidas, compatibilidad,
  limitaciones, evaluación y contacto (`privacidad@cutly.app`,
  asunto «Accesibilidad»).
- **Matriz y CI:** Playwright con `chromium` (suite completa), `firefox`,
  `webkit`, `mobile-chrome` (Pixel 7) y `mobile-safari` (iPhone 14) para
  `@compat`; `e2e/accessibility.spec.ts` (15 tests Chromium: axe WCAG 2.2 AA en
  estados clave, flujo completo solo con teclado, foco visible, reflujo, zoom,
  targets, reduced motion y sin JS) y `e2e/compatibility.spec.ts` (7 tests
  `@compat`: axe, flujo completo, teclado, reflujo 320/640/2560 px, movimiento
  reducido, sin JS y targets móviles); `a11y.spec.ts` cubre 7 rutas con tags
  WCAG 2.2 AA (incluye `target-size`). El job `e2e (Playwright)` instala
  Chromium, Firefox y WebKit con dependencias y amplía su timeout a 45 min sin
  cambiar el nombre del check requerido.
- **Verificación local (2026-12-29):** `pnpm verify` en verde; web 74 archivos /
  612 tests (91,85 % stmts / 86,4 % branches / 93,97 % funcs / 92,06 % lines),
  IA 221 passed + 1 skipped (93,12 %), E2E completo 112 tests (107 passed, 5
  skipped, 0 failed), `@compat` cross-project 30 passed + 5 skipped, y
  `pnpm perf:bundle` en verde (`/` 178,5 KB, `/app` 178,8 KB, `/offline`,
  `/privacidad`, `/terminos` y `/accesibilidad` 176,8 KB; editor 69,6 KB gzip).
- **Limitaciones:** auditorías manuales con NVDA/JAWS/VoiceOver/TalkBack y
  dispositivos físicos Safari/iOS/Android pendientes; WebKit/Playwright no
  equivale a Safari real; en Safari, Tab omite enlaces salvo que se active la
  navegación completa por teclado; Edge no se ejecuta como canal separado (mismo
  motor Chromium); JavaScript es obligatorio para editar; el recorte y los
  fondos IA siguen simulados; algunos navegadores reducen el canvas al exportar
  imágenes muy grandes (la UI avisa); IE/legacy no soportado.
- Detalle local en `docs/accessibility/F16_ACCESIBILIDAD_COMPATIBILIDAD.md`.

## Calidad y CI

- Hooks de Git: Husky ejecuta `lint-staged` antes de commit y `commitlint`
  valida Conventional Commits.
- CI (`.github/workflows/ci.yml`): formato, lint, tipos, tests, build y
  presupuesto de bundles (`pnpm perf:bundle`), E2E en Chromium y `@compat` en
  Firefox/WebKit/Pixel 7/iPhone 14 (incluye `performance.spec.ts`,
  `security.spec.ts`, `accessibility.spec.ts` y `compatibility.spec.ts`),
  Ruff/mypy/pytest, load/soak de IA (50 concurrentes + 100 ciclos), imágenes
  IA/web con Trivy HIGH/CRITICAL y SBOM CycloneDX, ZAP baseline, validación de
  OpenAPI, gitleaks y auditoría bloqueante de dependencias (`pnpm audit` +
  `pip-audit`).
- `main` se protege con 9 checks obligatorios; la regla está en
  `.github/branch-protection.json` y en `docs/operations/CI_CD.md`.

## Documentación

- [`ROADMAP.md`](./ROADMAP.md): plan maestro, fases y criterios. **Versionado.**
- [`design/`](./design/): F04–F07 versionado — flujos, wireframes, prototipo
  navegable, tokens, inventario, microcopy, accesibilidad, máquina de estados,
  validación/normalización de imágenes y contrato del BFF (`BFF_API.md`).
- `docs/`: requisitos, arquitectura, ADRs, diseño, operaciones y planificación.
  **Excluido de Git**; se mantiene en local y se respalda aparte. Incluye
  [`docs/design/F10_EDITOR_FONDOS.md`](./docs/design/F10_EDITOR_FONDOS.md) con
  atajos, biblioteca/licencias y comportamiento móvil del editor,
  [`docs/design/F12_EXPORTACION.md`](./docs/design/F12_EXPORTACION.md) con
  formatos, tamaños, límites, errores y pruebas de exportación,
  [`docs/design/F13_ESTADOS_RECUPERACION.md`](./docs/design/F13_ESTADOS_RECUPERACION.md)
  con comparación, estados, mapa de errores, recuperación y pruebas,
  [`docs/design/F14_RENDIMIENTO_MEMORIA_ALTA_RESOLUCION.md`](./docs/design/F14_RENDIMIENTO_MEMORIA_ALTA_RESOLUCION.md)
  con baseline y presupuesto de bundles, refinado 4096, memoria, cola de IA,
  load/soak y resultados, y
  [`docs/product/AI_BACKGROUND_POLICY.md`](./docs/product/AI_BACKGROUND_POLICY.md)
  con la política de contenido, moderación, costo y límites de los fondos IA
  (F11), además del ADR local
  [`docs/decisions/ADR-0010-ai-backgrounds-optional.md`](./docs/decisions/ADR-0010-ai-backgrounds-optional.md),
  [`docs/security/F15_SEGURIDAD_PRIVACIDAD.md`](./docs/security/F15_SEGURIDAD_PRIVACIDAD.md)
  con la evidencia, limitaciones y checklist de seguridad/privacidad/antiabuso
  (F15), y
  [`docs/accessibility/F16_ACCESIBILIDAD_COMPATIBILIDAD.md`](./docs/accessibility/F16_ACCESIBILIDAD_COMPATIBILIDAD.md)
  con la auditoría WCAG 2.2 AA, matriz de compatibilidad, resultados y
  limitaciones de accesibilidad (F16).
- [`openapi/`](./openapi/): contratos públicos e internos versionados.

## Restricciones clave

- No autenticación, no cuentas, no perfiles, no suscripciones, no panel admin.
- No usar base de datos para lo que pueda resolverse sin ella.
- Privacidad por diseño: procesar en memoria y no retener imágenes.
- Arquitectura sencilla, modular y mantenible; evitar complejidad innecesaria.

## Próximo paso

F16 completa la accesibilidad y compatibilidad entre navegadores: fundamentos
de teclado y foco (diálogos y hoja móvil con trampa de foco, retorno seguro,
foco a encabezados de estado), objetivos táctiles ≥44×44 px, alternativa
textual del canvas y `aria-keyshortcuts`, reflujo a 320 px y zoom 200 %,
`prefers-reduced-motion`, aviso sin JavaScript, axe WCAG 2.2 AA en 7 rutas y
estados clave, suites E2E `accessibility.spec.ts` (15 tests) y
`compatibility.spec.ts` (7 tests `@compat` × 5 proyectos: Chromium, Firefox,
WebKit, Pixel 7 e iPhone 14), CI con los tres motores instalados y declaración
pública `/accesibilidad` (estado «parcialmente conforme»). Pruebas: 74 archivos
/ 612 tests unitarios y de componente (cobertura 91,85 % statements / 86,4 %
branches / 93,97 % functions / 92,06 % lines), servicio IA 221 passed + 1
skipped (93,12 %), E2E completo 112 tests (107 passed, 5 skipped, 0 failed),
`pnpm perf:bundle` en verde (`/` 178,5 KB, `/app` 178,8 KB, `/offline` /
`/privacidad` / `/terminos` / `/accesibilidad` 176,8 KB, editor 69,6 KB gzip).
Limitación registrada: faltan auditorías manuales con lectores de pantalla
reales (NVDA/JAWS/VoiceOver/TalkBack) y pruebas en dispositivos físicos
Safari/iOS/Android; ZAP/Trivy/build de imagen tampoco se ejecutan en local (sin
Docker daemon ni Java) y su evidencia queda en los artefactos CI del primer run
del PR. La siguiente fase es **F17 (testing y aseguramiento de calidad)**.

Para el detalle operativo (límites, errores, métricas, fallback y rollback) hay
un runbook local en `docs/operations/AI_RUNBOOK.md` y el contrato interno en
[`openapi/cutly-ai.v1.yaml`](./openapi/cutly-ai.v1.yaml).
