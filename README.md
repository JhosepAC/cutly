# Cutly

Aplicación web anónima para eliminar el fondo de imágenes con IA y reemplazarlo
por colores, degradados, imágenes de una biblioteca, imágenes propias o fondos
generados por IA.

> **Estado: F00–F11 finalizadas.** El monorepo, la calidad de código, los tests,
> el CI, la protección de `main`, el design system, el shell de aplicación, la
> carga de imágenes, el BFF, el motor de eliminación de fondos con IA, el
> refinado de alpha/despill, el editor de fondos y composición en canvas y los
> fondos opcionales generados por IA están listos. En `/app` la selección, la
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
> estático si fallan. La UI todavía no consume el endpoint real de recorte y la
> exportación sigue **simulada** hasta F12.

## Alcance del producto

- Uso anónimo: sin registro, login, perfiles ni suscripciones.
- Flujo principal: subir → validar → quitar fondo → editar fondo → exportar.
- Fondos: color sólido, degradado, biblioteca curada, imagen propia y fondo
  generado por IA opcional (feature flag off por defecto, proveedor local
  determinista, moderación, consentimiento, tope de costo y divulgación).
- Editor en canvas local: escala/posición/encuadre, checkerboard visual, zoom,
  comparación antes/después, undo/redo y atajos de teclado.
- Exportación PNG/JPG (simulada hasta F12).
- Sin base de datos para el flujo principal y sin persistencia de imágenes por
  defecto.

## Estructura

```text
apps/web/          Next.js (App Router) + BFF (sesión, CSRF, límites, proxy IA)
services/ai/       FastAPI + motor rembg/ONNX Runtime (workers, métricas, Docker)
openapi/           Contratos OpenAPI 3.1 versionados (web y servicio IA)
benchmarks/f01/    Arnés reproducible del benchmark de IA
benchmarks/f09/    Set dorado, regresión visual y evaluación de refinado F09
scripts/           Utilidades de repositorio (validación de contratos)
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

| Comando                               | Qué hace                                     |
| ------------------------------------- | -------------------------------------------- |
| `pnpm dev`                            | Arranca el workspace en modo desarrollo.     |
| `pnpm build`                          | Build de producción (Turborepo).             |
| `pnpm lint`                           | ESLint en la web.                            |
| `pnpm typecheck`                      | `next typegen` + TypeScript estricto.        |
| `pnpm test`                           | Vitest + cobertura (umbrales en config).     |
| `pnpm test:e2e`                       | Playwright (build + start + Chromium).       |
| `pnpm format` / `pnpm format:check`   | Prettier.                                    |
| `pnpm ai:lint`                        | Ruff.                                        |
| `pnpm ai:typecheck`                   | mypy estricto.                               |
| `pnpm ai:test`                        | pytest con cobertura.                        |
| `pnpm validate:openapi`               | Valida ambos contratos OpenAPI.              |
| `pnpm design:check`                   | Tokens (42/42 AA) y prototipo F04.           |
| `pnpm design:check:tokens`            | Contraste WCAG de los tokens.                |
| `pnpm design:check:prototype`         | 17 estados, responsive, teclado y a11y.      |
| `pnpm verify`                         | Formato, tokens, lint, tipos, tests y build. |
| `pnpm docker:up` / `pnpm docker:down` | Levanta/para el stack de Compose.            |

## Docker Compose

```bash
docker compose up --build          # web + IA
docker compose --profile redis up  # añade Redis (opcional)
```

El servicio de IA no se expone a Internet en producción; en local publica el
puerto 8000 para depuración. Su imagen es multi-stage: descarga el modelo
`isnet-general-use`, comprueba el SHA-256 y lo hornea en `/opt/rembg`; el
contenedor corre como usuario no-root (uid 10001) con sistema de archivos de
solo lectura (`tmpfs` efímero en `/tmp`) y sin capabilities. El job CI
`ai-image` construye la imagen, la escanea con Trivy (`CRITICAL`, ignorando no
corregibles) y verifica usuario/modelo.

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

## Calidad y CI

- Hooks de Git: Husky ejecuta `lint-staged` antes de commit y `commitlint`
  valida Conventional Commits.
- CI (`.github/workflows/ci.yml`): formato, lint, tipos, tests, build, E2E,
  Ruff/mypy/pytest, validación de OpenAPI, escaneo de secretos y auditoría de
  dependencias.
- `main` se protege con checks obligatorios; el comando está en
  `.github/branch-protection.json` y `docs/operations/CI_CD.md`.

## Documentación

- [`ROADMAP.md`](./ROADMAP.md): plan maestro, fases y criterios. **Versionado.**
- [`design/`](./design/): F04–F07 versionado — flujos, wireframes, prototipo
  navegable, tokens, inventario, microcopy, accesibilidad, máquina de estados,
  validación/normalización de imágenes y contrato del BFF (`BFF_API.md`).
- `docs/`: requisitos, arquitectura, ADRs, diseño, operaciones y planificación.
  **Excluido de Git**; se mantiene en local y se respalda aparte. Incluye
  [`docs/design/F10_EDITOR_FONDOS.md`](./docs/design/F10_EDITOR_FONDOS.md) con
  atajos, biblioteca/licencias y comportamiento móvil del editor, y
  [`docs/product/AI_BACKGROUND_POLICY.md`](./docs/product/AI_BACKGROUND_POLICY.md)
  con la política de contenido, moderación, costo y límites de los fondos IA
  (F11), además del ADR local
  [`docs/decisions/ADR-0010-ai-backgrounds-optional.md`](./docs/decisions/ADR-0010-ai-backgrounds-optional.md).
- [`openapi/`](./openapi/): contratos públicos e internos versionados.

## Restricciones clave

- No autenticación, no cuentas, no perfiles, no suscripciones, no panel admin.
- No usar base de datos para lo que pueda resolverse sin ella.
- Privacidad por diseño: procesar en memoria y no retener imágenes.
- Arquitectura sencilla, modular y mantenible; evitar complejidad innecesaria.

## Próximo paso

F11 añade, de forma opcional y tras feature flag, los fondos generados por IA:
pestaña "IA" con presets, prompt validado y consentimiento, moderación
determinista en BFF y servicio IA, presupuesto de costo por sesión/IP, cliente
IA con timeouts/reintentos y validación de PNG, divulgación mediante badge,
metadatos y cabeceras `X-Cutly-AI-*`, limpieza de object URLs y fallback al
fondo estático Papel. El generador por defecto es local y determinista (PIL +
numpy, costo 0, sin red); el adaptador `managed` queda para evaluación futura
con revisión legal/DPA en F15. Pruebas: 62 archivos / 445 tests unitarios y de
componente (cobertura 92.38% statements / 87.23% branches), pruebas Python del
servicio IA (moderación, proveedores, timeout y kill switch) y 34 E2E (7
nuevos de IA: flag off/on, axe WCAG A/AA en la pestaña IA, moderación adversaria
y fallback, errores 502/504/salida inválida con reintento, cancelación y tope de
costo). La siguiente fase es F12 (exportación y descarga).

Para el detalle operativo (límites, errores, métricas, fallback y rollback) hay
un runbook local en `docs/operations/AI_RUNBOOK.md` y el contrato interno en
[`openapi/cutly-ai.v1.yaml`](./openapi/cutly-ai.v1.yaml).
