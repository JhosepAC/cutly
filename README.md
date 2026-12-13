# Cutly

Aplicación web anónima para eliminar el fondo de imágenes con IA y reemplazarlo
por colores, degradados, imágenes de una biblioteca, imágenes propias o fondos
generados por IA.

> **Estado: F00–F05 finalizadas.** El monorepo, la calidad de código, los tests,
> el CI, la protección de `main`, el design system y el shell de aplicación están
> listos. La máquina de estados y el flujo completo se pueden recorrer en `/app`
> con **mocks explícitos**. **Todavía no hay procesamiento real de imágenes**: la
> validación y normalización llegan en F06, y la IA en fases posteriores.

## Alcance del producto

- Uso anónimo: sin registro, login, perfiles ni suscripciones.
- Flujo principal: subir → validar → quitar fondo → editar fondo → exportar.
- Fondos: color sólido, degradado, biblioteca curada, imagen propia y fondo
  generado por IA (con feature flag, sujeto a viabilidad).
- Ajuste de encuadre/posición, comparación antes/después y exportación PNG/JPG.
- Sin base de datos para el flujo principal y sin persistencia de imágenes por
  defecto.

## Estructura

```text
apps/web/          Next.js (App Router) + BFF; health/ready y landing esqueleto
services/ai/       FastAPI; health/ready y configuración validada
openapi/           Contratos OpenAPI 3.1 versionados (web y servicio IA)
benchmarks/f01/    Arnés reproducible del benchmark de IA
scripts/           Utilidades de repositorio (validación de contratos)
docs/              Documentación de ingeniería (no versionada)
ROADMAP.md         Plan maestro (versionado)
```

## Stack

- **Web/BFF:** Next.js 16 (App Router), React 19, TypeScript estricto, Tailwind CSS 4.
- **IA:** Python 3.12, FastAPI, `rembg`/ONNX Runtime. Baseline `isnet-general-use`
  (Apache-2.0); `u2net` como fallback; BiRefNet-lite solo en ≥16 GB/GPU.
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

Arranque en local (dos terminales):

```bash
pnpm dev                    # web en http://localhost:3000
pnpm ai:run                 # IA en http://localhost:8000
```

Comprobaciones:

```bash
curl http://localhost:3000/api/v1/health
curl http://localhost:8000/health
```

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
puerto 8000 para depuración.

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
- [`design/`](./design/): F04 versionado — flujos, wireframes, prototipo
  navegable, tokens, inventario, microcopy y accesibilidad.
- `docs/`: requisitos, arquitectura, ADRs, diseño, operaciones y planificación.
  **Excluido de Git**; se mantiene en local y se respalda aparte.
- [`openapi/`](./openapi/): contratos públicos e internos versionados.

## Restricciones clave

- No autenticación, no cuentas, no perfiles, no suscripciones, no panel admin.
- No usar base de datos para lo que pueda resolverse sin ella.
- Privacidad por diseño: procesar en memoria y no retener imágenes.
- Arquitectura sencilla, modular y mantenible; evitar complejidad innecesaria.

## Próximo paso

F05 deja un shell navegable y accesible: landing, workspace demo, privacidad,
offline, 404/500, tema claro/oscuro/sistema, máquina de estados tipada con store,
cliente de `/api/v1/config`, feature flags y analítica sin PII. La siguiente fase,
F06, sustituye los mocks de carga por selección, validación, EXIF, preview y
normalización reales.
