# Cutly

Aplicación web anónima para eliminar el fondo de imágenes con IA y reemplazarlo
por colores, degradados, imágenes de una biblioteca, imágenes propias o fondos
generados por IA.

> **Estado: F00–F10 finalizadas.** El monorepo, la calidad de código, los tests,
> el CI, la protección de `main`, el design system, el shell de aplicación, la
> carga de imágenes, el BFF, el motor de eliminación de fondos con IA, el
> refinado de alpha/despill y el editor de fondos y composición en canvas están
> listos. En `/app` la selección, la validación por magic bytes, la orientación
> EXIF, la preview y el downscale son **reales y locales**; el BFF expone sesión
> anónima, CSRF, límites y proxy de IA; el servicio de IA ejecuta
> `rembg`/ONNX Runtime con workers en procesos separados, límites, timeout
> duro, métricas, errores estables y refinado de bordes con fallback a máscara
> base; el editor de fondos (color, degradado, biblioteca curada e imagen
> propia), el encuadre, el histórico undo/redo, la comparación y la experiencia
> móvil funcionan en canvas de forma local (F10). La UI todavía no consume el
> endpoint real de recorte y la exportación sigue **simulada** hasta F12.

## Alcance del producto

- Uso anónimo: sin registro, login, perfiles ni suscripciones.
- Flujo principal: subir → validar → quitar fondo → editar fondo → exportar.
- Fondos: color sólido, degradado, biblioteca curada, imagen propia y fondo
  generado por IA (con feature flag, sujeto a viabilidad).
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
  atajos, biblioteca/licencias y comportamiento móvil del editor.
- [`openapi/`](./openapi/): contratos públicos e internos versionados.

## Restricciones clave

- No autenticación, no cuentas, no perfiles, no suscripciones, no panel admin.
- No usar base de datos para lo que pueda resolverse sin ella.
- Privacidad por diseño: procesar en memoria y no retener imágenes.
- Arquitectura sencilla, modular y mantenible; evitar complejidad innecesaria.

## Próximo paso

F10 añade el editor de fondos y la composición en canvas en `apps/web`: motor
puro en `src/lib/composition/` (capas fondo→sujeto, Canvas 2D
`imageSmoothingQuality: "high"` y límites de transformación), fondos de color
con hex validado, degradados de 2–3 stops con ángulo, biblioteca curada de 8
PNG propios con licencia `CC0-1.0` y atribución visible, subida local de imagen
propia validada y sin envío al servidor, encuadre cover/contain, checkerboard
solo visual, zoom, comparación antes/después, undo/redo acotado a 20 pasos,
atajos de teclado y bottom sheet accesible en móvil. El recorte del sujeto
sigue siendo la máscara elíptica simulada de F06 (etiqueta “Recorte simulado”)
y la exportación sigue simulada hasta F12. Pruebas: 55 archivos / 371 tests
unitarios y de componente (cobertura 91.93% statements / 86.1% branches) y 27
E2E (5 nuevos, incluido axe, móvil y soak de 100 cambios + 30 fondos propios sin
fugas de object URLs). La siguiente fase es F11 (fondos por IA, opcional) o
F12 (exportación y descarga).

Para el detalle operativo (límites, errores, métricas, fallback y rollback) hay
un runbook local en `docs/operations/AI_RUNBOOK.md` y el contrato interno en
[`openapi/cutly-ai.v1.yaml`](./openapi/cutly-ai.v1.yaml).
