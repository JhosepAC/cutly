# Cutly

Aplicación web para eliminar el fondo de imágenes con IA y reemplazarlo por
colores, degradados, imágenes de una biblioteca, imágenes propias o fondos
generados por IA.

> **Estado: planificación.** Este repositorio contiene únicamente el roadmap, la
> documentación de ingeniería y el benchmark aislado de F01. **Todavía no hay
> implementación de la aplicación.** F01 tiene cierre técnico: baseline
> `isnet-general-use`; queda pendiente la revisión humana ciega y la validación
> en una VM real antes de F02.

## Alcance del producto

- Uso anónimo: sin registro, login, perfiles ni suscripciones.
- Flujo principal: subir → validar → quitar fondo → editar fondo → exportar.
- Fondos: color sólido, degradado, biblioteca curada, imagen propia y fondo
  generado por IA (con feature flag, sujeto a viabilidad).
- Ajuste de encuadre/posición, comparación antes/después y exportación PNG/JPG.
- Sin base de datos para el flujo principal y sin persistencia de imágenes por
  defecto.

## Documentación

- [`ROADMAP.md`](./ROADMAP.md): plan maestro, fases, dependencias, criterios de
  aceptación y seguimiento. **Versionado en Git.**
- `docs/`: requisitos, arquitectura, ADRs, diseño, desarrollo, operaciones y
  planificación. **Excluido de Git mediante `.gitignore`**; se mantiene en local
  y se actualiza durante el desarrollo.

## Stack propuesto (pendiente de validación en F01/F02)

- **Web/BFF:** Next.js (App Router), React, TypeScript estricto, Tailwind CSS.
- **IA:** servicio Python (FastAPI) con `rembg`/ONNX Runtime; estrategia
  local-first y adaptador de proveedores. Baseline decidido en F01:
  `isnet-general-use` (Apache-2.0); `u2net` como fallback; BiRefNet-lite solo en
  ≥16 GB/GPU. RMBG descartado por licencia no comercial.
- **Composición/exportación:** Canvas API + Web Worker en el navegador.
- **Infraestructura:** sin base de datos; Redis opcional para rate limiting;
  almacenamiento efímero solo si se adopta un modelo asíncrono.
- **Calidad:** Vitest, Playwright, pytest, ESLint, Prettier, Ruff, mypy.
- **Entrega:** Trunk Based Development, Conventional Commits, GitHub Actions.

Las decisiones definitivas y sus alternativas están en
`docs/architecture/` y `docs/decisions/`.

## Restricciones clave

- No autenticación, no cuentas, no perfiles, no suscripciones, no panel admin.
- No usar base de datos para lo que pueda resolverse sin ella.
- Privacidad por diseño: procesar en memoria y no retener imágenes.
- Arquitectura sencilla, modular y mantenible; evitar complejidad innecesaria.

## Próximo paso

Cerrar la revisión humana ciega de F01, validar latencia/memoria en una VM real
(F02/F18) y congelar la arquitectura y los contratos en F02 antes de escribir
código de producto. La evidencia del benchmark está en
[`benchmarks/f01/REPORT.md`](./benchmarks/f01/REPORT.md).
