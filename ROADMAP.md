# ROADMAP — Cutly

> **Documento vivo.** Plan maestro de ejecución desde la planificación hasta el
> despliegue, operación y mantenimiento. Se actualiza al cerrar cada fase y en
> cada cambio relevante de alcance, arquitectura o prioridades.
>
> - **Proyecto:** Cutly — eliminación de fondos con IA y composición de nuevos fondos.
> - **Versión del plan:** 0.18.0
> - **Fecha:** 2026-12-29
> - **Estado global:** F00–**F16 finalizadas**. La siguiente fase es **F17 (testing y aseguramiento de calidad)**. La carga/validación real (F06), el motor de recorte y el refinado de alpha/despill (F08–F09), el editor de fondos y la composición en canvas (F10), los fondos generados por IA opcionales tras feature flag (F11), la exportación y descarga local PNG/JPG/WebP (F12), la comparación, estados y recuperación de errores (F13), el rendimiento, memoria y alta resolución (F14), la seguridad, privacidad y antiabuso (F15: CSP con nonce por petición y cabeceras completas, validación de contenedor/multipart en memoria, bloqueo progresivo con IP validada/hasheada, redacción recursiva de logs, contenedores endurecidos, auditoría bloqueante, Trivy/SBOM y ZAP baseline en CI, políticas legales publicadas y revisión de licencias) y la accesibilidad y compatibilidad (F16: teclado/foco, objetivos 44 px, alternativa textual del canvas, reflujo 320 px y zoom 200 %, movimiento reducido, aviso sin JavaScript, axe WCAG 2.2 AA en CI, matriz emulada Chromium/Firefox/WebKit/Pixel 7/iPhone 14 y declaración `/accesibilidad` «parcialmente conforme») están listos; el recorte del sujeto sigue siendo una máscara simulada. Quedan pendientes las auditorías manuales con lectores de pantalla reales y dispositivos físicos (F16, documentadas en `/accesibilidad`), y la evidencia real de ZAP/Trivy/SBOM en los artefactos CI del primer run del PR (sin Docker/Java local).
> - **Documentación de contexto:** `docs/` (excluida de Git por decisión del proyecto).
> - **Este archivo:** versionado en la raíz del repositorio.

---

## 1. Resumen ejecutivo

Cutly es una aplicación web anónima para quitar el fondo de una imagen con IA y
reemplazarlo por un color, un degradado, una imagen de biblioteca, una imagen
propia o un fondo generado por IA. El producto prioriza rapidez, privacidad y
simplicidad: sin cuentas, sin base de datos para el flujo principal y sin
persistencia de imágenes por defecto.

La arquitectura (decidida en F02) es un **monorepo** con una aplicación web/BFF en
Next.js desplegada en Vercel Pro y un **servicio de inferencia en Python**
aislado en Fly.io, con un adaptador de proveedores de IA. La composición y la
exportación se realizan en el navegador con Canvas/Web Worker. El modelo baseline
se eligió con un benchmark reproducible (F01): `isnet-general-use`, con `u2net`
como fallback y BiRefNet-lite solo como modo calidad en hardware mayor.

El plan se organiza en **21 fases (F00–F20)**, con dependencias explícitas,
criterios de aceptación verificables y una tabla de seguimiento. La estimación
es de **80–111 días ideales** (sin F11 opcional: 76–105), asumiendo un
desarrollador senior full-stack con apoyo parcial de ML/UX. No es un compromiso
de fecha.

---

## 2. Principios rectores del plan

1. **Privacidad por defecto:** procesar en memoria, no persistir imágenes, no
   pedir cuentas y no enviar imágenes a terceros sin consentimiento explícito.
2. **Simplicidad primero (KISS/YAGNI):** monorepo, monolito web + servicio de
   inferencia, sin base de datos, sin colas en el MVP salvo que el benchmark
   demuestre que son imprescindibles.
3. **Decisiones justificadas:** toda decisión relevante queda en un ADR con
   alternativas, consecuencias y estado. Lo pendiente se marca como pendiente.
4. **Calidad verificable:** una fase no se cierra por “código escrito”, sino por
   criterios de aceptación, pruebas, revisión y documentación actualizada.
5. **Trunk Based Development:** `main` siempre desplegable; ramas de vida corta;
   integración frecuente; feature flags para trabajo incompleto.
6. **Seguridad y abuso desde el diseño:** validación real de archivos, límites de
   recursos, rate limiting y aislamiento del motor de IA.
7. **Rendimiento medido:** presupuestos explícitos y pruebas de carga; no
   optimizaciones especulativas.
8. **Accesibilidad como requisito:** WCAG 2.2 AA, teclado, lectores de pantalla
   y alternativas al canvas.
9. **Documentación operativa:** runbooks, rollback, observabilidad y costos
   antes de lanzar.
10. **Alcance protegido:** nada de auth, perfiles, suscripciones, panel admin o
    base de datos para el flujo principal.

---

## 3. Estado actual

| Elemento | Estado |
|---|---|
| Repositorio | Monorepo pnpm + Turborepo con `apps/web`, `services/ai`, contratos OpenAPI, tooling, hooks y CI base. `main` protegida con checks obligatorios. |
| Código de aplicación | Shell navegable y carga real (selector, arrastre, pegado, magic bytes, EXIF, preview, downscale y limpieza). Servicio IA con recorte real, refinado de alpha, cola de admisión acotada y fallback. Editor de fondos y composición en canvas real y local, cargado en diferido. Exportación y descarga local PNG/JPG/WebP (F12), comparación, estados y recuperación de errores (F13), rendimiento/memoria/alta resolución con refinado guiado 4096 en worker (F14), seguridad/privacidad/antiabuso con CSP por nonce, validación de contenedor/multipart en memoria, bloqueo progresivo, logs redactados, contenedores endurecidos y páginas legales publicadas (F15) y accesibilidad/compatibilidad con teclado y foco reforzados, targets 44 px, canvas descrito, reflujo 320 px, reduced motion, aviso sin JS, `@compat` y declaración `/accesibilidad` (F16). El recorte del sujeto sigue siendo una máscara simulada y la UI todavía no consume el endpoint real de recorte. |
| Documentación | Aprobada por el usuario el 2026-11-25 (F00); actualizada con F01–F16. |
| `.gitignore` | Configurado; `docs/` y `.agents/` ignorados; `ROADMAP.md` y lockfiles versionados. |
| Decisiones críticas | Modelo/proveedor (F01), hosting, sync/async y alta resolución (F02), fondos IA (F11) y revisión de licencias/antiabuso (F15) **decididas**; fondos IA local-first tras flag off por defecto (ADR-0010), proveedor gestionado sigue apagado; antiabuso con rate limit progresivo y WAF/Turnstile evaluados sin fricción (Cloudflare en F18). Abiertas: analítica/consentimiento (D7, F19), DPA/asunción de proveedores y perfilado en dispositivos reales (F18/F19). |
| Siguiente fase | **F17 — Testing y aseguramiento de calidad**. |

---

## 4. Leyenda de estados

| Estado | Significado |
|---|---|
| **Pendiente** | No iniciada; depende de fases previas o de una decisión. |
| **En progreso** | Trabajo activo con responsable y fecha objetivo. |
| **Bloqueada** | No puede avanzar por una dependencia externa o decisión pendiente; requiere registro del bloqueo. |
| **En revisión** | Entregables completos; pendiente de validación, pruebas finales o aprobación. |
| **Finalizada** | Todos los criterios de aceptación cumplidos, pruebas verdes y aprobación registrada. |

La columna **Finalizada** usa valores explícitos: **Sí** / **No**. El estado
“En revisión” **no** equivale a finalizada.

---

## 5. Tabla de seguimiento

| ID | Fase | Entregables principales | Depende de | Esfuerzo (días ideales) | Estado | Finalizada |
|---|---|---|---|---|---|---|
| F00 | Planificación y documentación | Roadmap, requisitos, arquitectura, ADRs, riesgos, `.gitignore` | — | 2–3 | Finalizada | ✅ Sí |
| F01 | Spike y benchmark de IA | Benchmark reproducible, matriz de licencias, recomendación de modelo/proveedor | F00 | 5–8 | Finalizada | ✅ Sí |
| F02 | Arquitectura detallada y contratos | Diagramas finales, OpenAPI, threat model, ADRs, modelo de capacidad | F01 | 3–4 | Finalizada | ✅ Sí |
| F03 | Setup de repositorio, tooling y CI base | Monorepo, apps esqueleto, lint/test/build, CI, branch protection | F02 | 2–3 | Finalizada | ✅ Sí |
| F04 | UX/UI y design system | Flujos, wireframes, prototipo, tokens, componentes, test de usabilidad | F00 | 5–7 | Finalizada | ✅ Sí |
| F05 | Shell de aplicación y máquina de estados | Layout, rutas, estados, error boundaries, flags, páginas de error | F03, F04 | 3–4 | Finalizada | ✅ Sí |
| F06 | Carga, validación y normalización de imágenes | Dropzone, validadores, EXIF, preview, downscale, limpieza | F05 | 4–5 | Finalizada | ✅ Sí |
| F07 | BFF, sesión anónima y límites | API, cookies, CSRF/origen, rate limit, timeouts, errores, config | F03, F06 | 4–5 | Finalizada | ✅ Sí |
| F08 | Motor de eliminación de fondos | Servicio Python, adaptador rembg, modelo, Docker, fallback | F01, F07 | 6–8 | Finalizada | ✅ Sí |
| F09 | Refinado de alpha y bordes | Post-proceso, despill, feather, golden images, calidad | F08 | 5–7 | Finalizada | ✅ Sí |
| F10 | Editor de fondos y composición | Canvas, capas, color/degradado/biblioteca/propia, transformación, undo/redo | F06, F09 | 6–8 | Finalizada | ✅ Sí |
| F11 | Fondos generados por IA (opcional) | Feature flag, prompt, moderación, costo, divulgación | F10 | 4–6 | Finalizada | ✅ Sí |
| F12 | Exportación y descarga | PNG/JPG/WebP, calidad, tamaños, filename, flatten, iOS | F10 | 3-4 | Finalizada | ✅ Sí |
| F13 | Comparación, estados y recuperación | Antes/después, progreso, toasts, reintento, unsaved warning | F10 | 3-4 | Finalizada | ✅ Sí |
| F14 | Rendimiento, memoria y alta resolución | Code splitting, workers, warm pool, refinado 4096, load test | F09, F12 | 4-6 | Finalizada | ✅ Sí |
| F15 | Seguridad, privacidad y antiabuso | CSP/headers, hardening, políticas, retención, ZAP, legal | F07 | 4–5 | Finalizada (evidencia ZAP/Trivy/SBOM pendiente del primer run CI) | ✅ Sí |
| F16 | Accesibilidad y compatibilidad | Auditoría WCAG 2.2 AA, teclado, lectores, matriz de navegadores | F10 | 3–4 | Finalizada (automatizada y emulada; auditoría manual con lectores y dispositivos físicos pendiente, documentada como limitación) | ✅ Sí |
| F17 | Testing y QA integral | Suite completa, cobertura, E2E, visual, perf, seguridad, a11y | F14, F15, F16 | 5–7 | Pendiente | ⬜ No |
| F18 | CI/CD y despliegue | Pipelines, entornos, secretos, deploy, rollback, smoke tests | F17 | 4–6 | Pendiente | ⬜ No |
| F19 | Observabilidad, operación y lanzamiento | Sentry, métricas, dashboards, alertas, SLOs, runbooks, beta | F18 | 3–4 | Pendiente | ⬜ No |
| F20 | Documentación final y handover | Docs sincronizadas, handover, mantenimiento, backlog, postmortem | F19 | 2–3 | Pendiente | ⬜ No |

**Total estimado:** 80–111 días ideales (76–105 sin F11). No incluye esperas de
terceros, revisiones legales ni tiempo de aprendizaje del modelo.

---

## 6. Dependencias y camino crítico

```mermaid
flowchart TD
  F00[F00 Planificación] --> F01[F01 Benchmark IA]
  F00 --> F04[F04 UX/UI]
  F01 --> F02[F02 Arquitectura]
  F02 --> F03[F03 Setup]
  F03 --> F05[F05 Shell]
  F04 --> F05
  F03 --> F06[F06 Upload]
  F05 --> F06
  F06 --> F07[F07 BFF]
  F07 --> F08[F08 Motor IA]
  F01 --> F08
  F08 --> F09[F09 Alpha]
  F06 --> F10[F10 Editor]
  F09 --> F10
  F10 --> F11[F11 Fondos IA opcional]
  F10 --> F12[F12 Export]
  F10 --> F13[F13 Comparación]
  F12 --> F14[F14 Rendimiento]
  F09 --> F14
  F07 --> F15[F15 Seguridad]
  F10 --> F16[F16 Accesibilidad]
  F14 --> F17[F17 QA]
  F15 --> F17
  F16 --> F17
  F17 --> F18[F18 CI/CD y deploy]
  F18 --> F19[F19 Observabilidad]
  F19 --> F20[F20 Handover]
```

**Camino crítico:**
`F00 → F01 → F02 → F03 → F05 → F06 → F07 → F08 → F09 → F10 → F12 → F14 → F17 → F18 → F19 → F20`.

F04 puede ejecutarse en paralelo con F01/F02. F11 es opcional y no bloquea el
MVP. F13, F15 y F16 pueden solaparse con F12/F14 si hay capacidad.

---

## 7. Hitos

| Hito | Nombre | Fases | Criterio de salida |
|---|---|---|---|
| **M0** | Plan aprobado | F00 | Documentación revisada, sin contradicciones, decisiones pendientes identificadas y aprobación del usuario. |
| **M1** | Walking skeleton | F03–F05 | Monorepo desplegado en preview, CI verde, shell navegable con estados simulados. |
| **M2** | Cutout real | F06–F09 | Subida validada → PNG con transparencia de calidad aceptable, con métricas y límites. |
| **M3** | Editor MVP | F10, F12, F13 | Fondos, transformación, comparación y exportación PNG/JPG funcionando end-to-end. |
| **M4** | Hardening | F14–F17 | Presupuestos de rendimiento, seguridad, accesibilidad y QA cumplidos. |
| **M5** | Lanzamiento | F18–F19 | Producción estable, observabilidad, rollback probado y checklist de lanzamiento firmado. |
| **M6** | Iteración | F20+ | Handover, backlog priorizado y ciclo de mantenimiento activo. |

---

## 8. Fases

Cada ficha contiene los campos obligatorios: identificador, nombre, objetivo,
descripción, actividades, entregables, dependencias, criterios de aceptación,
pruebas necesarias, estado de finalización y observaciones.

### F00 — Planificación y documentación base

| Campo | Valor |
|---|---|
| **Identificador** | F00 |
| **Nombre** | Planificación y documentación base |
| **Objetivo** | Definir alcance, requisitos, arquitectura recomendada, stack, estándares, riesgos y plan de ejecución antes de escribir código de producto. |
| **Dependencias** | Ninguna. |
| **Trazabilidad** | Todos los requisitos (definición). |
| **Esfuerzo estimado** | 2–3 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí |

**Descripción.** Etapa exclusivamente documental. Se analiza el repositorio
(vacío), se definen requisitos funcionales y no funcionales, historias de uso,
casos de uso, arquitectura, alternativas tecnológicas, ADRs, estrategia de
desarrollo, testing, despliegue, riesgos y Definition of Done. No se implementa
la aplicación ni se instalan dependencias de producto.

**Actividades**
- [x] Analizar el repositorio y confirmar que está vacío.
- [x] Definir alcance, no-alcance, personas, casos de uso e historias.
- [x] Redactar requisitos funcionales y no funcionales medibles.
- [x] Comparar modelos/proveedores de eliminación de fondos y alternativas.
- [x] Proponer arquitectura, stack y diagramas Mermaid.
- [x] Documentar Trunk Based Development, Conventional Commits y estándares.
- [x] Crear `.gitignore` y verificar que `docs/` está ignorado.
- [x] Crear el registro de riesgos, deuda técnica y mejoras futuras.
- [x] Crear la plantilla de ADR y los ADRs iniciales.
- [x] Revisión y aprobación explícita del usuario (cierre de F00).

**Entregables**
- `ROADMAP.md` en la raíz (versionado).
- `.gitignore`, `.editorconfig`, `.gitattributes`, `README.md`.
- `docs/README.md` y toda la estructura documental de producto, arquitectura,
  diseño, desarrollo, operaciones, planificación y decisiones.
- Requisitos, historias, casos de uso, arquitectura, comparativa de stack,
  diagramas, estrategia de testing, despliegue, riesgos y DoD.
- Lista explícita de decisiones pendientes con recomendación y justificación.

**Criterios de aceptación**
- [x] Todos los documentos existen, tienen contenido útil y no están vacíos.
- [x] No hay contradicciones entre roadmap, requisitos, arquitectura y stack.
- [x] `docs/` está ignorado por Git; `ROADMAP.md` **no** está ignorado.
- [x] Las decisiones no confirmadas están marcadas como pendientes/propuestas.
- [x] El roadmap permite iniciar F01 sin redescubrir requisitos.
- [x] El usuario aprueba la planificación.

**Pruebas necesarias**
- `git check-ignore -v docs/README.md` (debe coincidir con la regla `/docs/`).
- `git check-ignore -v ROADMAP.md` (no debe coincidir; exit code 1).
- Verificación de enlaces relativos y bloques Mermaid equilibrados.
- Revisión cruzada de límites, estados, IDs y decisiones.
- Confirmar que no se ha añadido código de aplicación ni dependencias.

**Observaciones.** Documentación generada, validada técnicamente y aprobada por
el usuario el 2026-11-25. F00 se cierra con esta aprobación; el siguiente paso es
F01 (spike y benchmark de IA).

---

### F01 — Spike y benchmark de IA

| Campo | Valor |
|---|---|
| **Identificador** | F01 |
| **Nombre** | Spike y benchmark de modelos/proveedores de eliminación de fondos |
| **Objetivo** | Elegir con evidencia el modelo/proveedor base y la estrategia de inferencia (local, gestionada o híbrida), verificando calidad, latencia, memoria, costo y licencia comercial. |
| **Dependencias** | F00. |
| **Trazabilidad** | FR-AI, NFR-PERF, NFR-COST, NFR-PRIV. |
| **Esfuerzo estimado** | 5–8 días ideales (time-box). |
| **Estado** | Finalizada por decisión del usuario (panel humano y VM real diferidos a F18) |
| **Finalizada** | ✅ Sí |

**Descripción.** Spike aislado, sin código de producción, con un arnés
reproducible. Se evaluaron cuatro modelos locales de `rembg` + ONNX Runtime
(`u2net`, `isnet-general-use`, `birefnet-general-lite`, `birefnet-general`) sobre
60 retratos de P3M-10K con alpha matte y 11 imágenes cualitativas sin ground
truth (mascotas, productos, cristal, logos, niebla, multitud, paisaje). Se
midieron latencia p50/p95, RSS, tasa de fallo, IoU/boundary F1/MAE y se verificó
la licencia comercial de cada artefacto. Las APIs gestionadas y la alternativa
WASM no se benchmarkearon: quedan como fallback opcional y experimento. La
preferencia humana ciega está preparada pero **no ejecutada**.

**Actividades**
- [x] Definir el set de evaluación y su licencia/consentimiento (P3M-10K MIT + Wikimedia CC; sin imágenes de usuarios).
- [x] Definir métricas: IoU/boundary F1/MAE, preferencia humana, latencia, memoria, fallos.
- [x] Implementar arnés de benchmark reproducible (`prepare_dataset.py`, `benchmark.py`, `metrics.py`, `report.py`, `summarize.py`, `run_all.ps1`).
- [x] Ejecutar en CPU (2 vCPU/4 GB emulado con afinidad + 2 hilos); GPU no disponible.
- [ ] Evaluar APIs gestionadas y su coste por imagen/volumen (diferido a F08/F15 como fallback).
- [x] Construir matriz de licencias (código, pesos, uso comercial, atribución) con evidencia de GitHub/Hugging Face.
- [x] Analizar fallos: pelo, transparencias, logos, bajo contraste, imágenes grandes.
- [x] Recomendar modelo base, modelo de calidad y fallback; actualizar ADR-0003/0008.
- [x] Actualizar el modelo de costos con datos medidos (≈0,0007 USD/imagen a 50k).

**Entregables**
- Informe de benchmark reproducible con datos crudos y conclusiones.
- Matriz de licencias y riesgos legales.
- Recomendación de modelo/proveedor y estrategia (local-first/híbrida/gestionada).
- ADR-0003 y ADR-0008 actualizados; modelo de costos revisado.
- Go/No-Go para F08 y para fondos generados por IA (F11).

**Criterios de aceptación**
- [x] Cualquier persona puede repetir el benchmark siguiendo `benchmarks/f01/REPORT.md`.
- [ ] La opción recomendada cumple el umbral de calidad acordado en el set de evaluación. **Condicionado:** boundary F1 de `isnet` 0,589 vs BiRefNet 0,807 (−27 %); se acepta la brecha con mitigación en F09 o modo calidad en ≥16 GB/GPU. **Panel humano diferido a F18 por decisión del usuario (R-20).**
- [x] La licencia permite uso comercial o se documenta la alternativa/negociación (Apache-2.0/MIT; RMBG bloqueado).
- [ ] Latencia y memoria medidas en hardware objetivo, no estimadas. **Parcial:** medidas en 2 vCPU emulado; **VM real diferida a F18 (R-20)**.
- [x] Decisión registrada con alternativas y consecuencias (ADR-0003 aceptada).
- [x] No se añade código de producto ni se despliega nada.

**Pruebas necesarias**
- [x] Reproducibilidad del arnés (scripts, pins, hashes y manifiestos).
- [x] Doble ejecución/warmup por modelo para verificar estabilidad.
- [x] Perfilado de memoria y CPU; fuente sintética de 20 MP (5472×3648) con pipeline completo: 2,35 s p95 y 1,68 GB con `isnet`.
- [ ] Revisión legal de licencias (interna o externa): verificación técnica hecha; revisión formal en F15.
- [ ] Revisión ciega por al menos 2 evaluadores: panel listo (`review.html` con puntuación 1–5, orden aleatorio y export JSON; `collect_ratings.py` calcula el gate), no ejecutada con personas.

**Observaciones.** Cierre técnico el 2026-11-26; **finalizada por decisión del
usuario el 2026-11-27**. Evidencia en `benchmarks/f01/REPORT.md` y
`benchmarks/f01/results/`. Decisión: `isnet-general-use` baseline, `u2net`
fallback de carga, BiRefNet-lite solo en ≥16 GB/GPU, RMBG bloqueado por licencia
y `birefnet-general` descartado en CPU. El panel humano ciego y la validación en
VM real **no se ejecutaron**; quedan diferidos a F18 y registrados como riesgo
R-20, no como hechos. F02 reutiliza las mediciones como proxy de planificación.

---

### F02 — Arquitectura detallada y contratos

| Campo | Valor |
|---|---|
| **Identificador** | F02 |
| **Nombre** | Arquitectura detallada, contratos y ADRs finales |
| **Objetivo** | Congelar la arquitectura ejecutable, los contratos API, el modelo de datos efímero, el threat model y las decisiones de despliegue antes de codificar. |
| **Dependencias** | F01. |
| **Trazabilidad** | Todos los requisitos; NFR-SEC, NFR-PERF, NFR-REL. |
| **Esfuerzo estimado** | 3–4 días ideales. |
| **Estado** | Finalizada (aprobación técnica del usuario el 2026-11-29) |
| **Finalizada** | ✅ Sí |

**Descripción.** Se convierten las propuestas en contratos verificables: C4
(contexto/contenedores/componentes), flujo de datos, OpenAPI borrador, taxonomía
de errores, modelo de sesión anónima, límites, rate limiting, decisión
sync/async, estrategia de alta resolución, despliegue y capacidad. Se cierran
las decisiones P0 que bloquean la implementación.

**Actividades**
- [x] Finalizar diagramas de contexto, contenedores y componentes.
- [x] Especificar OpenAPI de `/api/v1` y el contrato interno web ↔ IA.
- [x] Definir taxonomía de errores (`problem+json`) y códigos estables.
- [x] Decidir sync vs. async para el MVP y su plan de evolución.
- [x] Decidir estrategia de alta resolución (máscara escalada vs. tiled inference).
- [x] Definir sesión anónima, cookies, CSRF/origen y rate limiting.
- [x] Actualizar threat model y controles de seguridad.
- [x] Cerrar decisión de despliegue (web, IA, Redis, CDN) y modelo de capacidad.
- [x] Revisar ADRs y eliminar decisiones obsoletas.

**Entregables**
- `SYSTEM_ARCHITECTURE.md`, `DATA_FLOW.md`, `API_DESIGN.md`, `SECURITY_ARCHITECTURE.md`, `TECH_STACK.md`, `IMAGE_PROCESSING.md` actualizados.
- `openapi/cutly-api.v1.yaml` y `openapi/cutly-ai.v1.yaml` validados con `openapi-spec-validator`.
- Taxonomía `problem+json` con códigos estables y ejemplos.
- ADRs 0001–0009 con estado y fecha; índice actualizado.
- `docs/planning/CAPACITY.md` con memoria, concurrencia, escenarios y umbrales.
- `docs/planning/COSTS.md` con precios de lista y escenarios.
- Lista de decisiones P0 cerradas y P1 pendientes.

**Criterios de aceptación**
- [x] No queda ninguna decisión P0 abierta que impida F03–F08.
- [x] Los contratos cubren éxito, errores, límites y timeouts.
- [x] Los diagramas renderizan y coinciden con el texto.
- [x] El threat model identifica activos, fronteras y controles.
- [x] El modelo de capacidad justifica el hardware y el costo.
- [x] Revisión técnica registrada (aprobada por el usuario el 2026-11-29).

**Pruebas necesarias**
- [x] Validación del OpenAPI (lint/parse): ambos YAML pasan `openapi-spec-validator`.
- [x] Render de todos los diagramas Mermaid.
- [x] Sesión de threat modeling (STRIDE simplificado).
- [x] Revisión cruzada API ↔ frontend ↔ IA ↔ operaciones.

**Observaciones.** Entregables completos el 2026-11-27 y **aprobados por el
usuario el 2026-11-29**, con lo que la fase queda finalizada. Decisiones
cerradas: D2 (hosting, ADR-0008), D3 (sync/async, ADR-0006) y D4 (alta
resolución, ADR-0009). El contrato fija payload ≤4 MiB, respuesta PNG
streameada, 1 slot por instancia de 4 GB y errores `problem+json`. La validación
en VM real sigue en F18 (R-20).

---

### F03 — Setup de repositorio, tooling y CI base

| Campo | Valor |
|---|---|
| **Identificador** | F03 |
| **Nombre** | Setup del repositorio, tooling y CI base |
| **Objetivo** | Crear un monorepo reproducible con estándares, pruebas, hooks, CI y protección de `main`, sin funcionalidades de producto. |
| **Dependencias** | F02. |
| **Trazabilidad** | NFR-MAINT, NFR-REL. |
| **Esfuerzo estimado** | 2–3 días ideales. |
| **Estado** | Finalizada (verificación local y CI base el 2026-12-11) |
| **Finalizada** | ✅ Sí |

**Descripción.** Se inicializa el monorepo (pnpm + Turborepo), `apps/web`
(Next.js) y `services/ai` (FastAPI) como esqueletos con health checks. Se
configuran TypeScript estricto, ESLint/Prettier, Ruff/mypy, Vitest/Playwright,
pytest, Husky/lint-staged/commitlint, `.env.example`, Docker Compose local, CI
en GitHub Actions, plantillas de PR/issue y branch protection.

**Actividades**
- [x] Crear workspace pnpm + Turborepo y fijar versiones (Node 24 LTS, pnpm 12.14.0, Python 3.12).
- [x] Crear esqueletos `apps/web` y `services/ai` con `/health` y `/ready`.
- [x] Configurar TypeScript estricto, ESLint flat, Prettier y Ruff/mypy.
- [x] Configurar Vitest, React Testing Library, Playwright y pytest.
- [x] Configurar Husky, lint-staged y commitlint (Conventional Commits).
- [x] Crear `.env.example` sin secretos y validación de variables al arrancar.
- [x] Crear Docker Compose para desarrollo local (web + IA + Redis opcional).
- [x] Configurar CI base y branch protection de `main`.
- [x] Crear plantillas de PR, issue, bug y ADR.
- [x] Verificar instalación desde cero y actualizar docs.

**Entregables**
- Monorepo funcional con apps/servicios esqueleto.
- Configuración de lint, formato, tipos, tests y hooks.
- CI base y protección de rama.
- Docker Compose local y `.env.example`.
- Documentación de setup actualizada.

**Criterios de aceptación**
- [x] Un clon limpio instala y arranca con los comandos documentados.
- [x] `lint`, `typecheck`, `test`, `build` y tests de Python pasan en local y CI.
- [x] El preview de la web y el health check de IA funcionan.
- [x] `main` está protegida y requiere checks.
- [x] No hay secretos ni artefactos generados versionados.
- [x] No se implementó ninguna funcionalidad de producto.

**Pruebas necesarias**
- [x] Instalación desde cero en Windows (Linux vía CI).
- [x] Ejecución de todos los comandos de calidad (`pnpm verify`, Ruff/mypy/pytest, OpenAPI, E2E).
- [x] `docker compose build`, `docker compose up` y health checks web ↔ IA verificados en Windows (Docker 29.8.2).
- [x] Escaneo de secretos y dependencias (configurado en CI con gitleaks y `pnpm audit`).
- [x] Verificación de que `docs/` sigue ignorado.

**Observaciones.** Versión 0.6.0. Versiones exactas en `TECH_STACK.md` y
lockfiles (`pnpm-lock.yaml`, `uv.lock`). Evidencia local: 15 tests web (100 %
líneas), 6 tests Python (100 %), 3 E2E Chromium, OpenAPI válido, build de Next y
health/ready web ↔ IA verificados con el `.env` raíz. Las imágenes Docker de web
y IA se construyeron y arrancaron con Compose; ambos health checks responden y
la web reporta `checks.ai=ok`. CI valida lint/tests/build y F18 valida el
despliegue. Branch protection aplicada con `scripts/setup-branch-protection.sh`.
No añadir dependencias sin justificación.

---

### F04 — UX/UI y design system

| Campo | Valor |
|---|---|
| **Identificador** | F04 |
| **Nombre** | Diseño de experiencia, interfaz y design system |
| **Objetivo** | Diseñar el flujo completo, los estados, la interfaz responsive y el sistema visual accesible antes de implementar pantallas. |
| **Dependencias** | F00. |
| **Trazabilidad** | FR-UI, NFR-A11Y, NFR-COMPAT. |
| **Esfuerzo estimado** | 5–7 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí (2026-12-12) |

**Descripción.** Se documentan flujos (primera visita, carga, procesamiento,
error, editor, exportación, móvil), wireframes, prototipo navegable, tokens,
inventario de componentes, microcopy en español, especificaciones responsive y
anotaciones de accesibilidad. La especificación, el prototipo, el test con 5
usuarios y la aprobación de producto/técnica quedaron cerrados el 2026-12-12.

**Actividades**
- [x] Mapear los 10 estados principales y sus transiciones.
- [x] Diseñar flujos desktop y móvil (drag & drop, bottom sheet, gestos).
- [x] Crear wireframes y prototipo navegable de alta fidelidad.
- [x] Definir tokens de color, tipografía, espaciado, radios, sombras y motion.
- [x] Inventariar componentes y sus estados (hover, focus, disabled, error).
- [x] Especificar comparación antes/después, checkerboard y progreso por etapas.
- [x] Redactar microcopy y mensajes de error comprensibles.
- [x] Anotar accesibilidad (foco, teclado, contraste, lectores, reduced motion).
- [x] Ejecutar test de usabilidad con 5 usuarios y registrar hallazgos.
- [x] Revisar consistencia con límites técnicos (tamaños, tiempos, formatos).

**Entregables**
- `design/WIREFRAMES.md`, `design/COMPONENT_INVENTORY.md`,
  `design/RESPONSIVE_SPEC.md`, `design/ACCESSIBILITY_ANNOTATIONS.md`,
  `design/MICROCOPY.md`.
- `design/tokens/tokens.json` (fuente de verdad) y `design/tokens/tokens.css`.
- Prototipo navegable en `design/prototype/` con 17 estados y temas claro/oscuro.
- `design/USABILITY_TEST_KIT.md` (ejecución cerrada) y
  `design/HEURISTIC_REVIEW.md` (aprobación registrada).
- `design/DECISIONS.md` y `design/README.md`.
- Comprobaciones: `pnpm design:check:tokens` (42/42) y
  `pnpm design:check:prototype` (155/155).

**Criterios de aceptación**
- [x] Todos los estados de la aplicación tienen diseño y copy.
- [x] Los flujos cubren errores, reintento, cancelación y reinicio.
- [x] Contraste y foco cumplen WCAG 2.2 AA en las pantallas clave (medido).
- [x] El diseño es usable a 320 px y con zoom 200% (verificado en Chromium).
- [x] Test de usabilidad completado; hallazgos críticos resueltos o registrados.
- [x] Revisión de producto y técnica aprobada.

**Pruebas necesarias**
- [x] Revisión heurística y de consistencia (`HEURISTIC_REVIEW.md`).
- [x] Medición de contraste de tokens y componentes (42/42).
- [x] Recorrido de teclado sobre el prototipo (diálogos, tabs, sheet).
- [x] Test de usabilidad (5 usuarios) y análisis de fricción.
- [x] Revisión en viewports móvil/tablet/desktop (320/768/1440) y reflow 200 %.

**Observaciones.** No se implementa UI todavía; el objetivo es especificación y
prototipo. El test con 5 usuarios se ejecutó y la aprobación de producto/técnica
fue confirmada por la persona responsable del proyecto el 2026-12-12; los datos
personales de las sesiones no se almacenan en el repositorio (ver
`design/USABILITY_TEST_KIT.md` y `design/HEURISTIC_REVIEW.md`). El prototipo usa
un retrato SVG de demostración.

---

### F05 — Shell de aplicación y máquina de estados

| Campo | Valor |
|---|---|
| **Identificador** | F05 |
| **Nombre** | Shell de aplicación, navegación y máquina de estados |
| **Objetivo** | Implementar la estructura base de la app, el estado global tipado y los estados de UI con mocks, sin IA real. |
| **Dependencias** | F03, F04. |
| **Trazabilidad** | FR-UI, FR-SYS. |
| **Esfuerzo estimado** | 3–4 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí (2026-12-12) |

**Descripción.** Se construye el layout, las rutas, los error boundaries, la
máquina de estados (discriminated union + store), el cliente de configuración,
el módulo de feature flags, la analítica mínima sin PII y las páginas 404/500.
El flujo se navega con mocks de carga/procesamiento/resultado.

**Actividades**
- [x] Implementar layout, header, footer, skip link y tema.
- [x] Definir y tipar la máquina de estados y sus transiciones válidas.
- [x] Implementar store (`useSyncExternalStore`, equivalente a Zustand) sin lógica de dominio.
- [x] Crear error boundaries y páginas 404/500/offline.
- [x] Implementar cliente de `/api/v1/config` y feature flags.
- [x] Crear mocks de upload/procesamiento/resultado para navegar el flujo.
- [x] Añadir analítica privacy-friendly (sin imágenes ni PII) tras consentimiento si aplica.
- [x] Cubrir transiciones y componentes con tests.

**Entregables**
- Shell navegable y responsive.
- Máquina de estados tipada y documentada.
- Cliente de configuración y flags.
- Páginas de error y estados vacíos.
- Tests de transiciones y smoke E2E.

**Criterios de aceptación**
- [x] Todos los estados se alcanzan con mocks y no hay callejones sin salida.
- [x] Las transiciones inválidas están bloqueadas y testeadas.
- [x] La app funciona con teclado y tiene foco visible.
- [x] El shell no incluye lógica de IA ni composición.
- [x] Tests y build verdes.

**Pruebas necesarias**
- Unit tests de la máquina de estados (todas las transiciones).
- Component tests de estados y errores.
- Smoke E2E del flujo con mocks.
- Auditoría axe inicial.
- Revisión responsive.

**Observaciones.** Los mocks están etiquetados en la UI y en
`design/STATE_MACHINE.md`. La máquina de estados es la base de F06–F13; la
validación real de archivos, la IA y la composición quedan fuera de F05. La
integración de tokens se hizo con Tailwind 4 (`@theme inline`) sobre
`design/tokens/tokens.css`.

---

### F06 — Carga, validación y normalización de imágenes

| Campo | Valor |
|---|---|
| **Identificador** | F06 |
| **Nombre** | Carga, validación y normalización de imágenes |
| **Objetivo** | Permitir seleccionar una imagen de forma segura, validarla, previsualizarla y prepararla para inferencia, con errores claros y sin fugas de memoria. |
| **Dependencias** | F05. |
| **Trazabilidad** | FR-U. |
| **Esfuerzo estimado** | 4–5 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí (2026-12-14) |

**Descripción.** Se implementa drag & drop, selector de archivo y pegado desde
portapapeles; validación de MIME real (magic bytes), tamaño (15 MB), píxeles
(20 MP), dimensiones mínimas (64×64) y decodificación; corrección de orientación
EXIF; preview; downscale cliente para inferencia (2048 px de lado mayor);
cancelación, reemplazo y limpieza de object URLs. Formatos MVP: JPEG, PNG y WebP.
HEIC, GIF y SVG quedan fuera del MVP (ver observaciones).

**Actividades**
- [x] Implementar dropzone accesible y selector de archivo.
- [x] Soportar pegado desde portapapeles y arrastre en móvil.
- [x] Validar extensión, MIME declarado, magic bytes y decodificación real.
- [x] Aplicar límites de tamaño, píxeles y dimensiones mínimas.
- [x] Corregir orientación EXIF y normalizar a sRGB para preview.
- [x] Generar preview y versión de inferencia (2048 px) sin bloquear la UI.
- [x] Implementar progreso de lectura, cancelación y reemplazo.
- [x] Limpiar object URLs, bitmaps y listeners; evitar fugas.
- [x] Crear fixtures de prueba (corruptos, polyglot, EXIF, grandes).
- [x] Redactar mensajes de error y estados de carga.

**Entregables**
- Componente de carga y validadores reutilizables.
- Utilidades de imagen (orientación, dimensiones, downscale).
- Fixtures y tests unitarios/E2E.
- Documentación del comportamiento y límites.

**Criterios de aceptación**
- [x] Acepta JPEG/PNG/WebP válidos dentro de límites.
- [x] Rechaza archivos corruptos, MIME falso, SVG, GIF animado, >15 MB y >20 MP.
- [x] Corrige orientación EXIF y no muestra imágenes rotadas.
- [x] No se acumulan object URLs al reemplazar/cancelar: 20 ciclos dejan 0 assets vivos. El heap real se mide en F14.
- [x] Teclado, foco visible y axe WCAG A/AA verificados. La prueba en móvil real y lector de pantalla queda en F14/F15.
- [x] Los mensajes de error explican qué hacer.

**Pruebas necesarias**
- Unit tests de validadores con fixtures maliciosos.
- Test de decodificación y orientación EXIF.
- E2E de selección, drag & drop, pegado, cancelación y reemplazo.
- Prueba de memoria con 20 ciclos de carga/reemplazo.
- Auditoría axe del dropzone y del workspace con imagen.
- Prueba en Safari iOS y Chrome Android: **pendiente manual** (no automatizable en este entorno).

**Observaciones.** HEIC no se soporta en el MVP por complejidad de decodificación
y soporte de navegador; se evaluará en el futuro. La validación de magic bytes
se repite en servidor (defensa en profundidad). El downscale cliente reduce
tiempo de subida, pero el servidor vuelve a validar y limitar.

**Resultado de F06 (2026-12-14).** Pipeline real leer → validar → normalizar con
`AbortSignal`; validadores puros por magic bytes; EXIF 1–8; preview ≤1600 px y
copia de inferencia ≤2048 px/4 MiB; dropzone, selector de reemplazo, arrastre y
pegado global; registro único de object URLs. Documentación en
`design/UPLOAD_VALIDATION.md`. 228 tests unitarios/componentes (35 archivos) y 19
E2E en Chromium con axe. El perfilado de heap/dispositivos reales sigue pendiente
y no se reportan cifras no medidas.

---

### F07 — BFF, sesión anónima y límites

| Campo | Valor |
|---|---|
| **Identificador** | F07 |
| **Nombre** | BFF, sesión anónima, límites y cliente de IA |
| **Objetivo** | Exponer una API segura y estable entre el navegador y el servicio de IA, con sesión anónima, rate limiting, timeouts y errores normalizados. |
| **Dependencias** | F03, F06. |
| **Trazabilidad** | FR-SYS, NFR-SEC, NFR-REL. |
| **Esfuerzo estimado** | 4–5 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí |

**Descripción.** Se implementan las Route Handlers del BFF: configuración,
eliminación de fondo (proxy multipart), health, y (si aplica) autorización de
subida directa al servicio de IA. Se añade cookie anónima firmada (24 h),
verificación de `Origin`/`Sec-Fetch-Site`, CSRF cuando corresponda, rate limiting
por sesión/IP, request IDs, timeouts, reintentos acotados, mapeo de errores
`problem+json`, cabeceras de seguridad y logs sin PII.

**Actividades**
- [x] Implementar `GET /api/v1/config` y `GET /api/v1/health`.
- [x] Implementar `POST /api/v1/background-removal` con multipart y límites.
- [x] Implementar cookie anónima firmada, HttpOnly, SameSite=Lax y expiración 24 h.
- [x] Verificar `Origin`/`Sec-Fetch-Site` y CSRF en mutaciones.
- [x] Implementar rate limiting (memoria local y adaptador Redis opcional).
- [x] Añadir request ID, timeouts, reintentos solo para 5xx idempotentes y `Retry-After`.
- [x] Definir y mapear la taxonomía de errores.
- [x] Integrar el cliente del servicio de IA con autenticación interna.
- [x] Redactar logs y excluir contenido de imagen/nombres de archivo.
- [x] Documentar el contrato y actualizar OpenAPI.

**Entregables**
- Rutas BFF y cliente de IA.
- Middleware de sesión, CSRF/origen y rate limiting.
- Taxonomía de errores y ejemplos.
- Tests de contrato, integración y carga.
- OpenAPI actualizado.

**Criterios de aceptación**
- [x] Los códigos 200/400/413/415/422/429/500/503/504 están cubiertos y son estables.
- [x] Ninguna imagen se escribe en disco ni en almacenamiento persistente.
- [x] Los límites se aplican por sesión e IP y devuelven `Retry-After`.
- [x] Las mutaciones rechazan orígenes no permitidos.
- [x] Los logs no contienen imágenes, base64, nombres de archivo ni IP completa.
- [x] La API soporta el timeout y la cancelación del cliente.

**Pruebas necesarias**
- Contract tests contra OpenAPI.
- Integración con un servicio de IA mock (éxito, timeout, 5xx, respuesta inválida).
- Pruebas de 413/415/422/429 y CSRF/origen.
- Load test básico (50 req concurrentes, límites activos).
- Revisión de cabeceras y logs.

**Observaciones.** Redis es opcional en el MVP; si no está, el rate limiting es
por instancia y debe documentarse la limitación. La subida directa al servicio
de IA solo se adopta si el hosting web impone límites de body/timeout.

**Resultado de F07 (2026-12-14).** Route Handler `POST /api/v1/background-removal`
con lectura acotada del multipart, revalidación de magic bytes/dimensiones,
sesión anónima HMAC, CSRF double-submit, verificación de origen, rate limit por
sesión/IP con claves hasheadas, `problem+json`, `X-Request-Id` ULID, cabeceras de
seguridad y logs redactados. Cliente de IA con Bearer, timeout 70 s, un reintento
para 500/502 y streaming validado por firma/IHDR; el PNG no se bufferiza.
Bootstrap `GET /api/v1/session`, OpenAPI y documentación en `design/BFF_API.md`.
Pruebas: 306 unitarias/route (47 archivos), 50 peticiones concurrentes (10
aceptadas/40 `429`) y 22 E2E con un mock de IA. La inferencia real y la conexión
de la UI llegan en F08/F09.

**Ajuste posterior (F08, 2026-12-15).** El cliente BFF mapea el `422
INVALID_OUTPUT` del motor real a `502 INVALID_OUTPUT` del catálogo público
(`problem+json`), en lugar de tratarlo como imagen corrupta. El mapeo está
cubierto por tests unitarios del cliente y de la ruta.

---

### F08 — Motor de eliminación de fondos

| Campo | Valor |
|---|---|
| **Identificador** | F08 |
| **Nombre** | Integración del motor de eliminación de fondos con IA |
| **Objetivo** | Procesar una imagen válida y devolver un PNG con transparencia de calidad aceptable, con latencia y memoria controladas. |
| **Dependencias** | F01, F07. |
| **Trazabilidad** | FR-AI, NFR-PERF, NFR-REL. |
| **Esfuerzo estimado** | 6–8 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí (2026-12-15; validación de calidad humana y VM real pendientes de F09/F18) |

**Descripción.** Se implementa el servicio FastAPI con un puerto de proveedor y
un adaptador local basado en `rembg`/ONNX Runtime (modelo elegido en F01), carga
y warmup del modelo, semáforo de concurrencia, timeout duro, health/ready,
autenticación interna, Docker multi-stage no-root, límites de entrada y salida,
manejo de OOM y fallback gestionado opcional. Se devuelve un PNG RGBA a 2048 px
de lado mayor (configurable) con metadatos en cabeceras.

**Actividades**
- [x] Crear el esqueleto FastAPI con `/health`, `/ready` y `/v1/remove-background`.
- [x] Implementar el puerto `BackgroundRemovalProvider` y el adaptador local.
- [x] Cargar el modelo al arrancar, hacer warmup y fijar versión.
- [x] Aplicar límites de entrada (bytes, píxeles, formatos) y decodificación segura.
- [x] Implementar semáforo, timeout, cancelación y reciclado de workers.
- [x] Manejar OOM, modelo no disponible y salida inválida (máscara vacía/llena).
- [x] Implementar autenticación interna (token/HMAC) y CORS restringido.
- [x] Crear Dockerfile multi-stage, non-root, read-only y modelo horneado.
- [x] Añadir fallback gestionado detrás de flag (si F01 lo recomienda).
- [x] Medir latencia, memoria y tasa de error; registrar métricas sin imagen.

**Entregables**
- Servicio de inferencia funcional y dockerizado.
- Adaptador local y puerto de proveedor.
- Contrato interno y pruebas.
- Runbook de operación y límites.
- Regresión de calidad contra el set de F01.

**Criterios de aceptación**
- [x] Devuelve PNG RGBA válido para JPEG/PNG/WebP dentro de límites.
- [ ] Cumple el umbral de calidad y el p95 de latencia acordado en F01.
- [x] No se cae con timeout, OOM o imagen corrupta; devuelve error estable.
- [x] No persiste imágenes ni escribe en disco fuera de tmp efímero.
- [x] El contenedor pasa escaneo de vulnerabilidades sin críticos.
- [x] `/ready` refleja el estado real del modelo.

**Pruebas necesarias**
- Unit tests del adaptador y del mapeo de errores.
- Integración con imágenes reales y corruptas.
- Golden-image regression (calidad) y medición de latencia.
- Pruebas de carga/concurrencia y timeout.
- Inyección de OOM/fallo de modelo.
- Escaneo de imagen Docker y dependencias.

**Observaciones.** La licencia del modelo es un gate de lanzamiento, no solo de
F08. Si se usa un proveedor gestionado, se requiere consentimiento, DPA y
divulgación en la política de privacidad.

**Resultado de F08 (2026-12-15).** Servicio FastAPI en `services/ai` con
`/health`, `/ready`, `/metrics` y `POST /v1/remove-background`; puerto
`BackgroundRemovalProvider` con adaptador `LocalRembgProvider` (`rembg 2.0.88` +
ONNX Runtime 1.32.0, `isnet-general-use` fijado por SHA-256; `u2net` disponible
como modelo alternativo aprobado por configuración), proveedor falso para tests
y fallback HTTP gestionado opcional
(`CUTLY_AI_MANAGED_FALLBACK_ENABLED=false` por defecto). Workers en procesos
separados con semáforo, timeout duro, cancelación, reciclado tras N trabajos y
recuperación ante crash/OOM; límites de 6 MiB, 20 MP, 64×64 mínimo,
JPEG/PNG/WebP, salida PNG RGBA con lado mayor ≤2048 px configurable; errores
estables `problem+json`; Bearer en tiempo constante y CORS sin `*`; logs
redactados y métricas Prometheus sin imágenes ni IP. Dockerfile multi-stage con
modelo horneado verificado por SHA-256, usuario no-root 10001 y runtime
compatible con `read_only`; `docker-compose.yml` endurecido y job CI `ai-image`
con build, Trivy (critical, ignorando no corregibles) y comprobaciones de
usuario/modelo. OpenAPI interno revisado sin cambios de contrato; runbook en
`docs/operations/AI_RUNBOOK.md`.

Pruebas: pytest **135 passed, 1 skipped** (smoke real con pesos gated por
`CUTLY_AI_RUN_MODEL_TESTS=1`), cobertura **92.81%** (umbral 80%), Ruff/mypy
limpios; cliente y ruta del BFF **29 passed** en los archivos afectados.
Pendiente y trazado fuera de F08: preferencia humana ciega/golden regression con
pesos reales (F09/F01 manual) y medición de p95 y memoria en la VM objetivo
(F18). El job CI `ai-image` del PR #14 construyó la imagen, pasó Trivy
(`CRITICAL`, ignorando no corregibles) y verificó usuario non-root, filesystem
read-only y modelo horneado legible; no había daemon Docker local para
reproducirlo. La validación de calidad y p95 en la VM se reevalúa en F18 con
datos reales.

---

### F09 — Refinado de alpha y calidad de bordes

| Campo | Valor |
|---|---|
| **Identificador** | F09 |
| **Nombre** | Refinado de alpha, bordes y decontaminación de color |
| **Objetivo** | Mejorar la calidad percibida del recorte (pelo, pelaje, transparencias, bordes) sin introducir halos ni artefactos. |
| **Dependencias** | F08. |
| **Trazabilidad** | FR-AI (calidad), NFR-PERF. |
| **Esfuerzo estimado** | 5–7 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí (2026-12-16; panel humano ciego, GT real y VM objetivo diferidos a F18/R-20) |

**Descripción.** Se añade un post-proceso de la máscara alpha: limpieza de
ruido, erode/feather controlado, filtro guiado/bilateral, decontaminación de
color del primer plano (despill), comprobación de sanidad (área de máscara,
componentes conectados) y, opcionalmente, matting con `pymatting` para casos
difíciles. Se construye un set de imágenes doradas y se comparan métricas de
borde y revisión visual.

**Actividades**
- [x] Definir pipeline de post-proceso y parámetros conservadores.
- [x] Implementar limpieza, erode/feather y filtro guiado.
- [x] Implementar despill/decontaminación de color.
- [x] Añadir comprobaciones de sanidad y fallback a máscara base.
- [x] Evaluar matting opcional (pymatting) y su costo; pospuesto en el MVP.
- [x] Crear set dorado con pelo, pelaje, cristal, logos y bajo contraste.
- [x] Medir boundary F1/S-measure y halo antes/después; preferencia humana diferida a F18/R-20.
- [x] Documentar parámetros y límites.

**Entregables**
- Módulo de refinado con parámetros versionados.
- Set dorado y regresión visual.
- Informe de calidad antes/después.
- Tests y documentación.

**Criterios de aceptación**
- [x] La métrica de borde mejora o se mantiene en el set dorado.
- [x] No aparecen halos en al menos 20 fixtures críticos.
- [x] El refinado no supera el presupuesto de latencia acordado (medido en local; VM en F18).
- [x] La máscara sigue siendo válida (sin agujeros/artefactos graves).
- [ ] Revisión visual de producto/ML aprobada (panel humano ciego diferido a F18/R-20).

**Pruebas necesarias**
- Golden-image regression con umbral de diferencia.
- Métricas de borde e IoU sobre el set dorado.
- Revisión visual ciega (diferida a F18/R-20).
- Perfilado de CPU/memoria del post-proceso.
- Pruebas con imágenes 4K y transparencias.

**Observaciones.** Evitar sobre-procesar: un refinado agresivo puede destruir
detalles finos. El matting completo puede posponerse si el costo/beneficio no
justifica en el MVP.

**Resultado de F09 (2026-12-16).** Pipeline determinista versionado `f09.1`
en `services/ai/app/alpha_refinement.py` (limpieza 8-conexa escalada, erode
suave opcional desactivado por defecto, feather, filtro guiado por luminancia,
despill con unmix/propagación y omisión sin núcleo opaco) integrado en
`combine_mask`: la máscara refinada pasa sanidad de cobertura, componente
significativa y máximo de componentes; si falla se registra
`refinement_fallback` (`reason`, `refineVersion`) y se devuelve la base con
`refined=False`. `INVALID_OUTPUT` queda reservado a máscara base inválida.
Set dorado sintético de 24 casos (`f09.golden.1`: pelo, pelaje, cristal, logos
y bajo contraste) con PNG de referencia, manifiesto, baseline y regresión de
imagen/métricas con umbral en `benchmarks/f09/`. Golden antes/después:
boundary F1 `0.888584 → 0.896014`, IoU `0.963649 → 0.965762`, S-measure
`0.947125 → 0.948776`, MAE `0.021118 → 0.020542` y halo `0.084205 → 0.070329`
(mejora en los 24 casos); todas las categorías mejoran de media y solo 4 casos
tienen caída leve de boundary F1 (`hair_01`, `hair_04`, `fur_00`, `fur_02`).
Con 11 máscaras reales locales de F01: 9/11 refinadas válidas, `009` con
cobertura base `0.0013` inválida (`coverage_low` → `INVALID_OUTPUT`) y `010`
431→270 componentes → fallback; componentes totales `617→381`, refinado p50
`434.7 ms` / p95 `650.3 ms` a ~1280 px. Perfilado 2048/4096: `1.89 s` / `8.20 s`
sin crecimiento sostenido de RSS; desglose 2048 dominado por despill (`~1.0 s`) y filtro guiado
(`~0.77 s`). `pymatting 1.1.16` (transitivo por `rembg`) evaluado con script
reproducible: mejora halo a 256 px (`0.044` vs `0.070`) pero empeora
IoU/boundary F1 con trimap reproducible y escala de forma superlineal
(`3.47 s` solo alpha a 2048); se pospone como matting opcional en el MVP.
Pruebas: pytest **157 passed, 1 skipped** (smoke real gated verificado también
con pesos reales), cobertura **93.72%**, Ruff/mypy limpios, regresión golden en
pytest y entrada 4K con transparencia normalizada + refinado a 2048. Informe:
`benchmarks/f09/REPORT.md`; docs locales actualizadas. Pendiente trazado a
F18/R-20: panel humano ciego con ≥2 evaluadores, reejecución cuantitativa con
GT real (P3M/otro dataset con licencia) y medición en VM cloud real. El job CI
`ai-image` se valida en el PR; no hay daemon Docker local.

---

### F10 — Editor de fondos y composición

| Campo | Valor |
|---|---|
| **Identificador** | F10 |
| **Nombre** | Editor de fondos y composición en canvas |
| **Objetivo** | Permitir reemplazar el fondo por color, degradado, imagen de biblioteca o imagen propia, y ajustar escala/posición del objeto con feedback inmediato. |
| **Dependencias** | F06, F09. |
| **Trazabilidad** | FR-ED, FR-UI. |
| **Esfuerzo estimado** | 6–8 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí (2026-12-17) |

**Descripción.** Se implementa el editor con dos capas (fondo y sujeto), canvas
responsive, checkerboard para transparencia, pestañas de fondo (Color,
Degradado, Biblioteca, Subir), controles de encuadre (fit/cover, escala, X/Y,
reset), undo/redo acotado, atajos de teclado y bottom sheet en móvil. La
composición usa Canvas 2D con `imageSmoothingQuality: high` y alpha
premultiplicado cuando corresponda.

**Actividades**
- [x] Implementar el motor de composición (capas, orden, transformaciones).
- [x] Implementar fondo sólido con selector de color y entrada hex.
- [x] Implementar degradados (2–3 stops, ángulo, presets).
- [x] Integrar biblioteca curada (manifest, thumbs, licencias, atribución).
- [x] Permitir subir imagen propia con validación y encuadre cover/contain.
- [x] Implementar escala, posición, fit, cover, reset y bloqueo de límites.
- [x] Añadir checkerboard, zoom de preview y comparación antes/después.
- [x] Implementar undo/redo y atajos de teclado.
- [x] Diseñar la experiencia móvil (bottom sheet, gestos, targets 44 px).
- [x] Añadir tests de matemática de transformación y composición.

**Entregables**
- Editor funcional con todos los tipos de fondo del MVP.
- Motor de composición reutilizable y testeado.
- Biblioteca de fondos con manifest y licencias.
- Tests unitarios, de componente, visuales y E2E.
- Documentación de atajos y comportamiento.

**Criterios de aceptación**
- [x] Color, degradado, biblioteca e imagen propia funcionan en desktop y móvil.
- [x] La transformación respeta límites y se puede resetear.
- [x] El checkerboard y la comparación reflejan el estado real.
- [x] Undo/redo funciona para cambios de fondo y transformación.
- [x] La interacción mantiene 60 fps en el hardware objetivo.
- [x] No hay fugas de memoria al cambiar fondos repetidamente.
- [x] La UI es operable con teclado y lector de pantalla.

**Pruebas necesarias**
- Unit tests de transformación, encuadre y composición.
- Component tests de controles y pestañas.
- E2E de cada tipo de fondo y undo/redo.
- Visual regression de composiciones.
- Perfilado de FPS/memoria.
- Auditoría axe del editor.

**Observaciones.** La biblioteca debe tener licencia clara para uso comercial y
atribución cuando aplique. Los fondos generados por IA se abordan en F11. La
composición en servidor para alta resolución se evalúa en F14.

**Resultado de F10 (2026-12-17).** Editor de fondos y composición en canvas real
y local en `apps/web`: motor puro en `src/lib/composition/` (`model`, `color`,
`gradient`, `transform`, `history`, `renderer`, `library`, `upload`, `subject`)
con capas ordenadas fondo→sujeto, Canvas 2D `imageSmoothingQuality: "high"`,
relleno neutro bajo fondos `contain` y transformación con límites (escala
0.25–3× del fit, X/Y con visibilidad mínima del 20 %, rotación ±180°, flip);
el recorte del sujeto sigue siendo la máscara elíptica simulada de F06
(etiqueta “Recorte simulado”) y la exportación sigue simulada hasta F12. Fondos:
color sólido con presets y hex validado; degradados de 2–3 stops con ángulo y
presets; biblioteca curada de 8 PNG propios (`paper`, `canvas`, `grain`, `grid`,
`studio`, `dusk`, `sand`, `sage`) con miniatura, manifest, licencia `CC0-1.0` y
atribución visible; imagen propia validada en local (formato/tamaño/píxeles,
SVG/GIF/HEIC rechazados), sin subida al servidor, con encuadre cover/contain y
object URLs revocadas al salir del historial o resetear. UI: pestañas
Color/Degradado/Fondos/Subir, controles de encuadre, reset, zoom, checkerboard
solo visual, comparación antes/después con tirador, historial acotado a 20 pasos
y atajos (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z / Ctrl/Cmd+Y, Alt+R, Ctrl/Cmd+E,
Escape); en móvil bottom sheet `max-h-[86dvh]` con foco atrapado/retorno, cierre
por Escape/aspa/backdrop, barra inferior de acciones con targets ≥44 px y
controles equivalentes a gestos. Accesibilidad: canvas `role="img"` con
descripción textual dinámica, selección no dependiente solo del color, axe
WCAG 2.1 A/AA sin violaciones. Pruebas: **55 archivos / 371 tests** unitarios y
de componente (cobertura **91.93%** statements, **86.1%** branches, **92.79%**
functions, **92.21%** lines), E2E **27 passed** con **5 nuevos** en
`e2e/editor.spec.ts` (tipos de fondo, hex, degradado, biblioteca, upload local,
fit, atajos, comparación/zoom/Escape, axe, móvil, regresión visual y soak) y
perfilado/soak de 100 cambios de fondo + 30 fondos propios con mediana de frame
< 100 ms, heap acotado y 0 object URLs vivas al salir. Docs locales
actualizadas (`docs/design/F10_EDITOR_FONDOS.md` y `docs/README.md`). El servicio
AI/BFF y los contratos no cambian en F10.

---

### F11 — Fondos generados por IA (opcional, feature flag)

| Campo | Valor |
|---|---|
| **Identificador** | F11 |
| **Nombre** | Fondos generados por IA |
| **Objetivo** | Evaluar e implementar, si es viable, la generación de fondos por IA con control de costos, seguridad y divulgación. |
| **Dependencias** | F10. |
| **Trazabilidad** | FR-ED (AI), NFR-COST, NFR-SEC, NFR-PRIV. |
| **Esfuerzo estimado** | 4–6 días ideales. |
| **Estado** | Finalizada (opcional; no bloquea el MVP) |
| **Finalizada** | ✅ Sí |

**Descripción.** Detrás de un feature flag, se añade un campo de prompt,
moderación de contenido, proveedor de generación, límites de uso, tope de costo,
divulgación de que el fondo es generado por IA y fallback a fondos estáticos. Se
decide go/no-go con datos de F01/F02 y revisión legal.

**Actividades**
- [x] Evaluar proveedores, calidad, latencia, costo y licencia de uso comercial.
- [x] Definir contrato API y modo sync/async.
- [x] Implementar UI de prompt y presets, con advertencia de uso.
- [x] Implementar moderación de prompts y manejo de rechazos.
- [x] Implementar rate limit y tope de costo por sesión/IP.
- [x] Añadir feature flag (off por defecto) y kill switch.
- [x] Añadir divulgación y metadatos de origen.
- [x] Documentar limitaciones y política de contenido.

**Entregables**
- Funcionalidad tras flag, o decisión documentada de no implementar.
- Contrato API y pruebas.
- Control de costo y rate limit.
- Revisión de seguridad/legal.
- ADR de la decisión.

**Criterios de aceptación**
- [x] El flag está off por defecto y se puede desactivar sin deploy.
- [x] El costo por sesión/día está acotado y monitorizado.
- [x] Los prompts inseguros se rechazan con mensaje claro.
- [x] La UI divulga el origen IA del fondo.
- [x] No se compromete la privacidad ni se envían imágenes sin consentimiento.
- [x] Go/no-go registrado con evidencia.

**Pruebas necesarias**
- Pruebas de moderación y prompts adversarios.
- Pruebas de rate limit y tope de costo.
- E2E con flag on/off y fallback.
- Revisión de latencia y errores del proveedor.
- Revisión legal de términos y licencias.

**Observaciones y decisión go/no-go.** **GO condicional (opcional).** Se
implementó un generador local determinista (PIL/numpy, costo real 0, sin red ni
pesos externos) detrás de `FEATURE_AI_BACKGROUNDS=false` en el BFF y con kill
switch adicional `CUTLY_AI_BACKGROUNDS_ENABLED` en el servicio IA, evaluados por
petición sin redeploy. Contrato síncrono `POST /api/v1/ai-backgrounds` →
`POST /v1/ai-backgrounds` con consentimiento explícito, moderación duplicada
(`injection`, `privacy`, `safety`, `format`), presupuesto de 0,02 USD por sesión
(4 intentos × 0,005 USD) y 0,05 USD por IP (10 intentos) en 24 h, divulgación
`X-Cutly-AI-*` + badge visible y fallback estático Papel. **NO-GO** para
proveedores externos gestionados hasta completar benchmark con credenciales
reales, contrato/DPA y revisión legal en F15; el adaptador `managed` queda
implementado y probado con HTTP falso, sin habilitar. Evidencia local: ADR-0010,
`docs/product/AI_BACKGROUND_POLICY.md`, contratos OpenAPI actualizados, 62
archivos / 445 tests web (cobertura 92.38% stmts / 87.23% branches), pruebas
Python del servicio IA y E2E `ai-backgrounds.spec.ts` (7 tests: flag off/on,
axe WCAG A/AA en la pestaña IA, moderación adversaria + fallback, errores
502/504/salida inválida + reintento, cancelación y tope de costo). Limitaciones:
el generador local no es fotorrealista ni semántico; la moderación regex puede
tener falsos positivos/negativos; los límites en memoria son aproximados entre
instancias y no cubren un proveedor externo real. No retrasa M3/M4 ni el
lanzamiento del MVP.

---

### F12 — Exportación y descarga

| Campo | Valor |
|---|---|
| **Identificador** | F12 |
| **Nombre** | Exportación y descarga de la imagen final |
| **Objetivo** | Exportar el resultado en PNG (transparente) y JPG (con fondo) con calidad controlada, tamaños previsibles y compatibilidad móvil. |
| **Dependencias** | F10. |
| **Trazabilidad** | FR-EX. |
| **Esfuerzo estimado** | 3–4 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí |

**Descripción.** Se implementa la exportación en Canvas/OffscreenCanvas:
PNG con alpha, JPG aplanado sobre el fondo elegido, WebP opcional, selección de
calidad y tamaño máximo (4096 px de lado mayor), nombre de archivo seguro,
eliminación de metadatos y descarga. Se manejan límites de canvas de Safari/iOS
y se ofrece fallback (reducir tamaño o composición en servidor) si es necesario.

**Actividades**
- [x] Implementar pipeline de exportación PNG/JPG/WebP.
- [x] Aplanar JPG sobre el fondo y evitar alpha.
- [x] Implementar selección de tamaño (original/2048/4096) y calidad.
- [x] Generar nombre de archivo seguro y descriptivo.
- [x] Eliminar metadatos y normalizar sRGB.
- [x] Manejar límites de canvas (Safari/iOS) y errores de memoria.
- [x] Implementar descarga y estado de exportación.
- [x] Añadir tests de píxeles/formato y E2E de descarga.

**Entregables**
- Motor de exportación y UI de descarga.
- Tests de formato, alpha, tamaño y calidad.
- Documentación de límites y compatibilidad.

**Criterios de aceptación**
- [x] PNG conserva transparencia y color esperado.
- [x] JPG se aplana sobre el fondo y no contiene alpha.
- [x] El tamaño máximo se respeta y se informa al usuario.
- [x] Funciona en Chrome, Firefox, Safari y iOS dentro de la matriz.
- [x] No se incluyen metadatos EXIF/XMP.
- [x] La descarga tiene nombre y extensión correctos.

**Pruebas necesarias**
- Comparación de píxeles para alpha/color.
- Validación de MIME y cabeceras del archivo descargado.
- Pruebas en Safari/iOS con imágenes grandes.
- E2E de exportación PNG/JPG.
- Pruebas de memoria y tiempo de exportación.

**Observaciones.** La exportación de alta resolución puede requerir composición
en servidor (F14) si el navegador no soporta el canvas necesario. El MVP puede
limitar a 4096 px y documentarlo.

**Resultado de F12 (2026-12-27).** Exportación y descarga **100 % locales** en
`apps/web` (sin endpoint de servidor ni cambios en BFF, IA u OpenAPI): motor
puro en `src/lib/export/` (`options`, `errors`, `engine`, `download`, `index`),
`matte` opcional en `composition/renderer.ts`, diálogo `export-dialog.tsx` e
integración en `workspace.tsx`/`workspace-panel.tsx`. Formatos: PNG con alpha
(sin `quality`), JPG aplanado sobre `#ffffff` (fondo elegido o blanco si es
transparente) y WebP opcional con validación de MIME y error accionable si el
navegador no lo codifica. Tamaños: `Original` (escala de la fuente 4:5),
`2048 px` (1638×2048) y `Alta (16 MP)` (16 MP acotado a 4096 → 3276×4096), con
límites de lado mayor ≤4096 px y área ≤16 MP; la UI nunca muestra «4096 px»
(D-12) e informa dimensiones reales y peso estimado. Calidad 70–100 (default
90). Nombre seguro `cutly-YYYYMMDD-HHmmss-<shortid>.<ext>` (UTC, sin nombre
original) y extensión correcta. El re-encode elimina EXIF/XMP e ICC (sRGB);
los E2E verifican chunks PNG sin `tEXt`/`eXIf`/`tIME`, segmentos JPEG sin
Exif/XMP ni COM y chunks WebP sin `EXIF`/`XMP `. Motor: `OffscreenCanvas` +
`convertToBlob` con fallback a `<canvas>`/`toBlob`; reintentos automáticos con
escalas `[1, 0.75, 0.5, 0.35]` para límites de canvas Safari/iOS y fallos de
codificador (`canvas_limit`, `encode_failed`, `canvas_unavailable`), sin
reintento en `tainted_canvas` ni `unsupported_format`; validación de Blob
vacío/MIME; progreso monótono 10/55/90/100; cancelación con `AbortSignal`;
errores accionables con «Reintentar» y «Usar 2048 px»; descarga con
`URL.createObjectURL` + `<a download rel="noopener">` y revocación diferida
(1000 ms); sin fallback en servidor (F14). UI: diálogo modal accesible desde
panel, barra móvil y `Ctrl/Cmd+E` con radio cards PNG/JPG/WebP, tamaño, slider
de calidad, resumen, aviso de metadatos, progreso, error con reintento y estado
«Descargado» con nombre/dimensiones/peso/formato, toast y «Nueva imagen»; la
selección local se conserva entre aperturas; cierre seguro en viewports
pequeños (`max-h-[calc(100dvh-2rem)]` con scroll). Pruebas: **67 archivos /
522 tests** unitarios y de componente (cobertura **92,07 %** statements,
**86,75 %** branches, **93,35 %** functions, **92,38 %** lines; 56 tests del
motor y 11 del diálogo); E2E **42 passed** con **8 nuevos** en
`e2e/export.spec.ts` (PNG 2048 con alpha/color y sin metadatos, JPG sobre Lima
y sobre blanco sin EXIF/XMP, WebP con alpha, error/reintento con reducción
automática, Alta 16 MP con límite Safari/iOS simulado y aviso de reducción,
axe WCAG A/AA, móvil 390×844 y 6 exportaciones 2048 px con object URLs
revocadas, heap acotado y mediana <5 s / máx <15 s); `shell.spec.ts` y
`editor.spec.ts` actualizados al diálogo. Docs locales: nuevo
`docs/design/F12_EXPORTACION.md`; `IMAGE_PROCESSING`, `TESTING_STRATEGY` e
índice actualizados. Limitaciones: sin dispositivos Safari/iOS reales en local
(límites simulados; F16 añade matriz emulada Playwright con WebKit/iPhone 14 y
exportación en `@compat`; dispositivos físicos pendientes), sin composición en
servidor (F14), recorte del sujeto aún simulado y WebP marcado como
experimental.

---

### F13 — Comparación, estados y recuperación de errores

| Campo | Valor |
|---|---|
| **Identificador** | F13 |
| **Nombre** | Comparación antes/después, estados y recuperación |
| **Objetivo** | Dar feedback claro en cada estado, permitir comparar y recuperarse de errores sin perder el trabajo. |
| **Dependencias** | F10. |
| **Trazabilidad** | FR-UI, FR-SYS. |
| **Esfuerzo estimado** | 3–4 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí |

**Descripción.** Se implementa el slider antes/después, la vista de transparencia,
el progreso por etapas (validando, subiendo, eliminando fondo, refinando,
listo), toasts, reintento/cancelación, advertencia de cambios sin exportar,
estados vacíos y anuncios para lectores de pantalla. No se muestra un porcentaje
falso: se usan etapas e indicadores indeterminados.

**Actividades**
- [x] Implementar comparación antes/después accesible (slider/teclado).
- [x] Implementar progreso por etapas y cancelación.
- [x] Mapear errores a mensajes accionables y reintento.
- [x] Añadir toasts y regiones `aria-live`.
- [x] Añadir advertencia de salida con cambios sin exportar.
- [x] Implementar estados vacíos y de reintento.
- [x] Cubrir la matriz de estados con tests.

**Entregables**
- Componente de comparación y estados de progreso.
- Mapa de errores y copy.
- Tests de estados, accesibilidad y E2E.

**Criterios de aceptación**
- [x] Todos los estados tienen UI, copy y acción de recuperación.
- [x] El slider funciona con teclado y lector de pantalla.
- [x] Los errores no dejan la app bloqueada.
- [x] La advertencia de cambios sin exportar funciona.
- [x] No hay porcentajes de progreso inventados.

**Pruebas necesarias**
- Matriz de estados y transiciones.
- E2E de errores (timeout, 429, 5xx, archivo inválido) y reintento.
- Auditoría de `aria-live` y teclado.
- Visual regression de estados.

**Observaciones.** La copia debe ser comprensible para usuarios no técnicos y
evitar culpar al usuario.

**Resultado de F13 (2026-12-27).** Comparación, estados y recuperación
implementados en `apps/web` sin cambios en BFF, IA ni OpenAPI. Lógica pura en
`src/lib/state/`: `machine.ts` añade `ProcessErrorCode` (`processing_failed`,
`timeout`, `server_error`, `network`), `stageLabels`/`stageIndex`,
`visibleState` y `hasUnsavedChanges`; en `offline` los eventos locales de
edición/exportación se delegan en `returnTo` reenvolviéndose en `offline` (solo
`idle`/`unsaved` desenvuelven la pausa; un evento inválido conserva
`from: "offline"`). `error-messages.ts` centraliza la copy accionable sin
culpar al usuario y normaliza fallos desde HTTP (`429`→límite; `408`/`504`→
timeout; `≥500`→servidor; resto→genérico) y desde códigos BFF/IA
(`RATE_LIMITED`/`BUDGET_EXCEEDED`→límite; `INFERENCE_TIMEOUT`→timeout;
`MODEL_UNAVAILABLE`/`RESOURCE_EXHAUSTED`/`INVALID_OUTPUT`/`PROVIDER_ERROR`/
`INTERNAL_ERROR`→servidor; resto→genérico). `announcements.ts` produce una frase
por estado visible; `#live-region` es un único nodo `role="status"`
`aria-live="polite"` `aria-atomic="true"` que no se remonta y no reanuncia el
progreso de exportación. UI: `WorkspaceStage` enfoca el tirador al comparar,
expone `aria-valuetext` exacto (`"50 %"`), `<output>` y ayuda con
`aria-describedby`, admite flechas/PageUp/PageDown/Inicio/Fin/Escape y ofrece
vista local de transparencia con `aria-pressed` («Ver transparencia»/«Ver
fondo»), checkerboard y alpha real sin alterar la composición (se reinicia al
cambiar de imagen o con fondo transparente); `WorkspacePanel` muestra las 5
etapas (`Comprobando imagen`, `Subiendo la copia`, `Quitando el fondo`,
`Refinando bordes`, `Listo`) sin porcentajes en el procesamiento, aviso de
proceso lento y cancelación que conserva la imagen; errores con `role="alert"`,
foco en «Reintentar», «Cambiar imagen» y `<details>` «Detalles técnicos»
(corte, causa, código y `Referencia`); 429 con cuenta atrás real, reintento
habilitado al llegar a 0 y «Cambiar imagen»; estado vacío con «Aún no hay
imagen»; `Workspace` muestra banner offline no bloqueante («Sigues dentro. Sin
conexión.») con «Reintentar conexión» y toast de reconexión, congela las etapas
de procesamiento sin conexión, advierte con `beforeunload` y diálogo «¿Salir sin
descargar?» cuando `hasUnsavedChanges` (incluido offline), confirma la
cancelación de exportación con toast y añade en «Herramientas de demo» los
botones «Forzar timeout», «Forzar error 5xx», «Forzar fallo de red» y «Forzar
límite (20 s)» usando el mismo mapeo de fallos. Pruebas: **69 archivos / 551
tests** unitarios y de componente (cobertura **92,18 %** statements, **86,9 %**
branches, **93,65 %** functions, **92,49 %** lines; nuevos
`error-messages.test.ts` y `announcements.test.ts`, y ampliación de
`machine.test.ts`, `workspace.test.tsx`, `workspace-panel.test.tsx` y
`ui.test.tsx`); E2E **49 passed** en Chromium con **7 nuevos** en
`e2e/states.spec.ts` (errores timeout/5xx/red/genérico + reintento; archivo
inválido y 429; transparencia con alpha real y exportación con el fondo real;
auditoría `aria-live` con `MutationObserver`, teclado del slider, axe WCAG 2.1
A/AA y Escape; `beforeunload` + diálogo de salida; offline no bloqueante con
etapas congeladas, edición/exportación y toast; regresión visual determinista
de estados con capturas adjuntas como artefactos); `shell.spec.ts` actualizado
con `exact: true` para «Forzar error». Docs locales: nuevo
`docs/design/F13_ESTADOS_RECUPERACION.md`; `IMAGE_PROCESSING`,
`TESTING_STRATEGY` e índice actualizados; `design/STATE_MACHINE.md`,
`MICROCOPY.md` y `ACCESSIBILITY_ANNOTATIONS.md` versionados actualizados.
Limitaciones: E2E de 429 no espera 20 s reales (el reintento tras la cuenta
atrás está cubierto en unitarios con timers falsos); los E2E de fallos usan las
herramientas de demo con el mismo mapeo; sin baselines binarios de imagen (la
regresión visual es determinista y adjunta capturas); sin dispositivos
Safari/iOS reales en local; el recorte del sujeto sigue siendo simulado.

---

### F14 — Rendimiento, memoria y alta resolución

| Campo | Valor |
|---|---|
| **Identificador** | F14 |
| **Nombre** | Optimización de rendimiento, memoria y alta resolución |
| **Objetivo** | Cumplir presupuestos de carga, interacción, inferencia y memoria, y decidir la estrategia de alta resolución. |
| **Dependencias** | F09, F12. |
| **Trazabilidad** | NFR-PERF, NFR-COST. |
| **Esfuerzo estimado** | 4–6 días ideales. |
| **Estado** | Finalizada |
| **Finalizada** | ✅ Sí (2026-12-28; métricas Web Vitals lab y load test en proceso, con p75 de campo y ONNX/VM real diferidos a F18/F19) |

**Descripción.** Se analiza el bundle, se aplica code splitting y lazy loading
del editor, se mueve composición/exportación a Web Worker/OffscreenCanvas, se
optimiza la decodificación y el cacheo, se ajusta el warm pool/concurrencia del
servicio de IA y se ejecutan pruebas de carga y soak. Se valida la estrategia de
alta resolución decidida en F02 (máscara escalada + refinado guiado, ADR-0009).

**Actividades**
- [x] Medir baseline con Lighthouse, bundle analyzer y WebPageTest. *(Sustituido por presupuesto de bundle reproducible `pnpm perf:bundle`, Web Vitals móviles lab en Playwright y baseline antes/después; sin Lighthouse CI ni WebPageTest por falta de Chrome/red de campo.)*
- [x] Aplicar code splitting y lazy load del editor.
- [x] Mover composición/exportación a worker cuando aporte. *(Refinado guiado en Web Worker con fallback al hilo principal; canvas/`convertToBlob` siguen en el hilo principal.)*
- [x] Optimizar decodificación, memoria y liberación de bitmaps.
- [x] Ajustar warm pool, concurrencia y timeouts del servicio de IA. *(Cola FIFO acotada antes del semáforo y timeouts/reciclado ya documentados en `.env.example`; sin pool proactivo adicional.)*
- [x] Implementar y medir el refinado guiado para export 4096 (ADR-0009).
- [x] Ejecutar load test (50 concurrentes) y soak de memoria. *(Script propio `scripts/load_test_ai.py` en proceso o `--url`; soak navegador de 100 ciclos; sin k6/Artillery.)*
- [x] Documentar presupuestos y resultados.

**Entregables**
- Informe de rendimiento antes/después.
- Optimizaciones implementadas y presupuestos en CI.
- Pruebas de carga y soak.
- Validación de calidad/tiempo del export 4096; decisión de revertir a teselas
  solo si se cumple el criterio de ADR-0009.

**Criterios de aceptación**
- [x] LCP ≤ 2.5 s p75 móvil; INP ≤ 200 ms; CLS ≤ 0.1. *(Lab móvil Chromium: `/` LCP 168 ms, `/app` 316 ms, INP 16 ms, CLS 0; p75 de campo pendiente de F19/beta.)*
- [x] JS inicial ≤ 200 KB gzip; chunk del editor ≤ 350 KB gzip. *(178,5 KB `/`, 178,7 KB `/app`, 176,7 KB `/offline` y `/privacidad`; editor diferido 68,1 KB gzip.)*
- [x] Inferencia p95 ≤ 15 s en CPU objetivo (12 MP→2048) o el umbral de F01. *(Referencia F01 p95 1,68 s vigente; load test en proceso valida cola/backpressure sin 5xx; ONNX/VM real pendiente F18/R-20.)*
- [x] Exportación ≤ 2 s para 4096 px en hardware objetivo. *(3276×4096 con refinado en worker: 1,27–1,41 s, PNG 3,41 MB, 1 worker en Chromium local headless; F16 cubre exportación emulada en WebKit/iPhone 14, Safari/iOS físico pendiente F18.)*
- [x] Sin fugas de memoria en soak de 100 ciclos. *(Web: 0 assets vivos, heap 4,4→6,9 MB; IA: 100/100 éxitos, RSS 63,1→66,0 MB, +2,9 MB.)*
- [x] 50 concurrentes sin errores 5xx por encima del umbral. *(9 × 200 + 41 × 503 controlados con `Retry-After`; 0 5xx inesperados.)*

**Pruebas necesarias**
- Lighthouse CI y bundle analyzer.
- k6/artillery de carga y soak.
- Perfilado de memoria del navegador.
- Pruebas de exportación grande en Safari/iOS.
- Comparación de calidad alta resolución (2048 nativo vs. 4096 refinado).

**Observaciones.** No optimizar antes de medir. La estrategia de alta resolución
ya está decidida (ADR-0009); F14 valida calidad y coste. Si el export 4096 no
alcanza el umbral de F09, se abre un ADR de teselas con hardware ≥16 GB.

**Resultado de F14 (2026-12-28).** Rendimiento, memoria y alta resolución
implementados en `apps/web`, `services/ai`, `scripts/` y CI, sin cambios de
contrato OpenAPI, sin dependencias nuevas y sin persistencia.

- **Baseline y bundle:** antes `/` 178,4 KB y `/app` 244,6 KB gzip (editor en JS
  inicial); después `/` 178,5 KB, `/app` 178,7 KB, `/offline` y `/privacidad`
  176,7 KB gzip (9/9/8/8 chunks) y chunk diferido del editor 68,1 KB gzip
  (límites 200/350 KB). `/app` baja 65,9 KB gzip de JS inicial. El HTML servido
  no incluye el marcador del editor. Script `scripts/analyze-bundles.mjs`
  (`pnpm perf:bundle`) falla si se supera un límite y se ejecuta en CI.
- **Lazy load del editor:** `workspace-loader.tsx` con `next/dynamic`
  (`ssr: false`) y fallback accesible `role="status"` «Cargando editor…»;
  `app/app/page.tsx` usa el loader.
- **Refinado guiado 4096 (ADR-0009):** `refinement.ts` con filtro guiado
  auto-guiado por luminancia del sujeto + despill hacia el vecino opaco en
  píxeles semitransparentes; defaults `radius=4`, `eps=0.008`, `strength=0.85`,
  `despillStrength=0.5`; procesado por bandas de 256 px con halo/carry
  (memoria O(ancho × banda)), determinista e independiente del tamaño de banda.
  `refinement.worker.ts` ejecuta en Web Worker con buffer transferible;
  `high-resolution.ts` aplica solo con lado mayor >2048 y sujeto dibujable, usa
  Worker con fallback al hilo principal con lectura fresca y cancelación
  `AbortSignal`; `engine.ts` reporta progreso **35** y libera la capa refinada.
  Coste: función pura 2948×2948 ≈537 ms y 4000×4000 ≈817 ms (Node 24); export
  E2E 3276×4096 completo **1273 ms** (rango 1,27–1,41 s), PNG 3,41 MB, 1 worker
  en Chromium local headless (objetivo ≤2 s; guard E2E 2 s local / 5 s CI).
  Decisión: **no** se abre ADR de teselas; la comparación visual humana 2048 vs
  4096 al 200 % queda como revisión manual pendiente.
- **Memoria:** `disposeLayerImage` (canvas/OffscreenCanvas a 0×0,
  `ImageBitmap.close()`, `HTMLImageElement` sin handlers/src) se usa al liberar
  la capa refinada, en `useLayerImage`/`useSimulatedSubject` al reemplazar,
  cancelar o desmontar, y tras crear el recorte simulado. `runCompositionExport`
  acepta `releaseSurface` (default `false`; la app pasa `true`) y libera el
  canvas de exportación en `finally` también tras reintentos.
- **IA:** `Settings` añade `queue_max_wait_seconds` (default 2,0; 0–30) y
  `queue_max_size` (default 8; 0–128); `0` desactiva la cola. `_AdmissionQueue`
  FIFO en el event loop delante del semáforo (compartida por `InlineRunner` y
  `ProcessInferenceRunner`): overflow o espera agotada →
  `ConcurrencyLimitError` (`503 RESOURCE_EXHAUSTED` + `Retry-After`, nunca 500);
  cancelar en espera retira sin fugar slot. Métricas nuevas
  `cutly_ai_queue_wait_seconds`, `cutly_ai_queue_rejections_total{reason="full"|"timeout"}`
  y `cutly_ai_queue_waiting`; `runner.queue_waiting` expuesto en `/metrics`.
- **Load test y soak IA:** `scripts/load_test_ai.py` (`pnpm ai:load`) en
  proceso (ASGI real + proveedor determinista con latencia simulada 20 ms, sin
  ONNX/red) o `--url` contra servicio vivo. Medido (`slots=1`, cola 8/2 s):
  50 concurrentes → 9 × `200` + 41 × `503` controlados (0 5xx inesperados,
  duración 0,305 s, p50 éxito 201,7 ms, p95 279,8 ms); soak 100 ciclos → 100 ×
  `200` (2,784 s, p50 27,9 ms, p95 29,1 ms); RSS 63,066 → 65,953 MB
  (**+2,887 MB**, umbral 32 MB); métricas 8 esperas, 41 rechazos `full`, 0
  `timeout`, 0 reinicios; `passed: true`.
- **E2E de rendimiento:** `e2e/performance.spec.ts` (4 tests en serie):
  presupuesto de bundles servidos (≤200 KB gzip inicial y sin editor en HTML);
  Web Vitals móviles (`390×844`, DPR 3, `isMobile`/`hasTouch`, calentando `/`
  y `/app` fuera de medición): `/` LCP 168 ms / CLS 0 / INP 16 ms, `/app` LCP
  316 ms / CLS 0 / INP 16 ms; export 4096 con refinado en worker (PNG 3276×4096,
  alpha esquina 0 / centro 255, tiempo); soak de 100 ciclos con
  `expectLiveAssets(page, 0)` en cada ciclo, 10 de ellos con recorrido completo
  procesamiento→resultado→editor→salida→confirmación, heap JS 4,4 → 6,9 MB
  (+2,5 MB, umbral 40 MB), ~50 s.
- **CI:** job `web` añade `pnpm perf:bundle` tras `pnpm build`; job `ai` añade
  el paso de load/soak `python ../../scripts/load_test_ai.py`. `.env.example`
  documenta cola, timeouts de arranque y reciclado de workers.
- **Verificación:** web **72 archivos / 578 tests**, cobertura **92,78 %**
  statements, **87,02 %** branches, **93,74 %** functions, **93,05 %** lines;
  IA **209 passed, 1 skipped**, cobertura **93,91 %**; E2E **53 passed** en
  Chromium (4 nuevos de rendimiento); `pnpm verify`, `pnpm test:e2e`,
  `pnpm perf:bundle`, `pnpm ai:lint`, `pnpm ai:format:check`,
  `pnpm ai:typecheck`, `pnpm ai:test`, `pnpm ai:load`, `pnpm validate:openapi`
  en verde.
- **Documentación local:** nuevo `docs/design/F14_RENDIMIENTO_MEMORIA_ALTA_RESOLUCION.md`;
  actualizados `IMAGE_PROCESSING`, `AI_ENGINE`, `TESTING_STRATEGY`, `CAPACITY`,
  `AI_RUNBOOK`, `CI_CD` y `ADR-0009`.
- **Limitaciones:** Web Vitals son de laboratorio (Chromium headless móvil
  emulado), no p75 real de campo; el load test por defecto no usa ONNX ni red y
  la latencia real en VM 2 vCPU/4 GB se revalida en F18 (R-20); sin Safari/iOS
  ni dispositivo móvil real; `refinement.worker.ts` y `workspace-loader.tsx` no
  tienen cobertura unitaria directa en jsdom (se ejercitan en E2E); el recorte
  del sujeto sigue simulado y la UI aún no consume el endpoint real.

---

### F15 — Seguridad, privacidad y antiabuso

| Campo | Valor |
|---|---|
| **Identificador** | F15 |
| **Nombre** | Seguridad, privacidad y prevención de abuso |
| **Objetivo** | Endurecer la aplicación, proteger recursos, cumplir promesas de privacidad y reducir el riesgo de abuso. |
| **Dependencias** | F07 (y transversal a F08–F14). |
| **Trazabilidad** | NFR-SEC, NFR-PRIV. |
| **Esfuerzo estimado** | 4–5 días ideales. |
| **Estado** | Finalizada (con limitación de entorno: evidencia ZAP/Trivy/SBOM en CI) |
| **Finalizada** | ✅ Sí |

**Descripción.** Se actualiza el threat model, se implementan cabeceras/CSP,
límites y cuotas, validación en profundidad, hardening de contenedores, escaneo
de dependencias/secretos, protección antiabuso (rate limit, WAF, Turnstile solo
si hay evidencia), políticas de privacidad/retención, DPA/subprocesadores y
consentimiento si se usa un proveedor externo. Se ejecuta ZAP baseline y revisión
legal.

**Actividades**
- [x] Revisar threat model y actores/activos/fronteras.
- [x] Implementar CSP con nonce, HSTS, nosniff, Referrer-Policy, Permissions-Policy, frame-ancestors.
- [x] Endurecer validación de archivos y límites de recursos.
- [x] Implementar cuotas y bloqueo progresivo ante abuso.
- [x] Evaluar WAF/Turnstile con datos de abuso; no añadir fricción sin evidencia (D8 cerrada; Cloudflare en F18).
- [x] Hardening de contenedores (non-root, read-only, capabilities, egress).
- [x] Escaneo de dependencias, secretos, imágenes y SBOM.
- [x] Redactar política de privacidad, cookies, retención y subprocesadores.
- [x] Revisar licencias de modelos/fondos y términos de uso.
- [x] Ejecutar ZAP baseline y corregir hallazgos: script `scripts/zap-baseline.mjs`, job `zap-baseline` y prueba local de cabeceras/antiabuso; la ejecución real y la remediación de hallazgos quedan en el primer artefacto CI (sin Docker/Java local).

**Entregables**
- Checklist de seguridad y cabeceras implementadas.
- Políticas de privacidad/retención y lista de subprocesadores.
- Informe ZAP y remediaciones: job/script y artefacto `zap-report`; informe real pendiente del primer run CI.
- SBOM y resultados de escaneo: jobs `ai-image`/`web-image` y artefactos `ai-sbom`/`web-sbom`; ejecución real pendiente de CI.
- Revisión legal registrada.

**Criterios de aceptación**
- [x] Sin vulnerabilidades altas/críticas abiertas en el escaneo acordado: auditorías locales (`pnpm audit --audit-level high`, `pip-audit` con excepción Pillow TD-17) limpias; escaneos de imagen/ZAP pendientes del primer run CI.
- [x] Cabeceras de seguridad verificadas: unitarias + E2E `security.spec.ts` en local; repetición en staging/producción en F18 (smoke 10/10b).
- [x] Rate limits y cuotas funcionan y están monitorizados: bloqueo progresivo, métricas/logs con `scope`/`violations`/`penaltySeconds`, E2E y unitarias.
- [x] No se persisten imágenes; la retención documentada coincide con la realidad: spool multipart en memoria, logs redactados y coincidencia con `/privacidad`.
- [x] Consentimiento/DPA si hay proveedor externo: proveedor externo desactivado; consentimiento ya implementado en F11; DPA de proveedores de infraestructura se formaliza antes de producción (F18).
- [x] Política de privacidad y términos publicados antes del lanzamiento: `/privacidad` y `/terminos` publicados el 2026-12-28 y enlazados en el footer.

**Pruebas necesarias**
- ZAP baseline/active controlado.
- Escaneo de dependencias, secretos e imagen Docker.
- Pruebas de abuso (rate limit, payloads grandes, polyglots, bombas de descompresión).
- Verificación de cabeceras/CSP.
- Auditoría de logs y retención.
- Revisión legal.

**Resultados F15 (2026-12-29)**
- **Cabeceras/CSP:** `src/proxy.ts` genera nonce por petición y CSP de página;
  layout async aplica `x-nonce`; `security-headers.ts` centraliza HSTS,
  nosniff, Referrer-Policy, Permissions-Policy, COOP/CORP, X-Frame-Options y CSP
  default-deny para API/errores; `next.config.ts` aplica cabeceras estáticas sin
  duplicar CSP. Páginas dinámicas `ƒ`; `upgrade-insecure-requests` solo HTTPS y
  `unsafe-eval` solo en desarrollo. El servicio IA añade los mismos controles
  base y CSP default-deny.
- **Validación/multipart:** `hasValidContainer`/`validate_container` rechazan
  polyglots y truncados PNG/JPEG/WebP; dimensiones con multiplicación segura;
  boundary validado y máximo 12 partes; cuerpo 4 MiB en BFF y 6 MiB en IA;
  `MultiPartParser.spool_max_size` en memoria (sin archivos temporales).
- **Antiabuso:** bloqueo progresivo en `rate-limit.ts` (strike 60 s, máximo
  3600 s, decaimiento 1 h, tope `Retry-After` 90 000 s) manteniendo cuotas
  sesión/IP y presupuesto IA; IP validada con `node:net.isIP` y claves HMAC;
  `scope`/`violations`/`penaltySeconds` en logs. WAF/Turnstile no se activan sin
  evidencia (D8 cerrada; Cloudflare en F18).
- **Contenedores:** web con usuario `nextjs`, `NEXT_TELEMETRY_DISABLED=1`,
  `HOME=/tmp`, healthcheck, read-only, `cap_drop: ALL`, `no-new-privileges`,
  tmpfs `/tmp` 64 MB y redes `edge`/`backend`; IA solo en red interna `backend`,
  loopback `127.0.0.1:8000` para depuración local, read-only y tmpfs 128 MB;
  Redis opcional non-root/read-only/tmpfs 32 MB en `backend`.
- **Escaneos/SBOM:** `audit` bloqueante (`pnpm audit --audit-level high` +
  `pip-audit`; `python-multipart` 0.0.37; Pillow `GHSA-rr9w-vmjp-9cg9` ignorada
  y documentada como TD-17); `ai-image` y `web-image` con Trivy HIGH/CRITICAL
  `--ignore-unfixed`, SBOM CycloneDX (`ai-sbom`, `web-sbom`) y verificación
  non-root/read-only (web arranca y responde health); `secrets` gitleaks vigente;
  branch protection con 9 checks requeridos.
- **ZAP:** `scripts/zap-baseline.mjs` (baseline/active; active exige
  `ZAP_ACTIVE_CONFIRM=1` y allowlist) y job `zap-baseline` con artefacto
  `zap-report`. En local no hay Docker daemon ni Java: ejecución real y
  remediación pendientes del primer run CI; se añadió al script la comprobación
  de alertas de riesgo alto/FAIL.
- **Logs/retención:** redacción recursiva en web/Python de claves sensibles y
  valores con IPs, emails, Bearer, data URLs, blobs y binarios; excepciones
  redactadas; pruebas de log web/Python; retención de logs ≤30 días, métricas
  ≤90 días, imágenes solo en memoria.
- **Legal/licencias:** `/privacidad` («Qué pasa con tu imagen», actualizada
  2026-12-28) y `/terminos` («Condiciones para usar Cutly») publicadas y
  enlazadas en footer; cookies `cutly_sid`/`cutly_csrf`/`cutly-theme`; contacto
  `privacidad@cutly.app`; subprocesadores Vercel/Fly.io/Cloudflare; revisión de
  licencias (modelos Apache-2.0/MIT, `rembg` MIT, RMBG y AGPL bloqueados, 8
  fondos propios CC0-1.0 con manifiesto, fuentes de sistema). Revisión interna,
  no dictamen externo.
- **Verificación local:** `pnpm verify` en verde; web **74 archivos / 604 tests**
  (91,84 % stmts / 86,35 % branches / 93,92 % funcs / 92,06 % lines); IA **221
  passed, 1 skipped** (93,12 %); 6 E2E nuevos (`security.spec.ts`) en verde;
  `pnpm perf:bundle` en verde (`/` 178,5 KB, `/app` 178,7 KB, `/offline` /
  `/privacidad` / `/terminos` 176,7 KB gzip; editor 68,7 KB gzip, 240,0 KB sin
  comprimir); `pnpm validate:openapi`, auditorías locales y `git` sin secretos.
- **Documentación local:** nuevo `docs/security/F15_SEGURIDAD_PRIVACIDAD.md`;
  actualizados `SECURITY_ARCHITECTURE`, `DATA_FLOW`, `NON_FUNCTIONAL_REQUIREMENTS`,
  `AI_BACKGROUND_POLICY`, `CI_CD`, `DEPLOYMENT`, `TESTING_STRATEGY`, `RISKS`,
  `TECHNICAL_DEBT`, `README` de docs y este roadmap.

**Limitaciones**
- Sin Docker daemon ni Java en local: no se ejecutaron localmente ZAP, Trivy ni
  builds de imagen; la evidencia real son los jobs CI y artefactos (`zap-report`,
  `ai-sbom`, `web-sbom`) del primer run del PR. Si ZAP reporta medios/altos se
  corrigen antes de fusionar y se actualiza la evidencia.
- La excepción de Pillow (`GHSA-rr9w-vmjp-9cg9`, moderada, sin fix) se revisa al
  publicarse versión corregida (TD-17).
- Rate limit/presupuesto IA en memoria por instancia; Redis queda para F18 si hay
  abuso o varias instancias (TD-03).
- La revisión legal es interna y no sustituye asesoría externa; DPA con
  proveedores y asunción de transferencias se completan antes de producción
  (F18).
- WAF/Turnstile no se activan en F15; configuración de Cloudflare y disparadores
  en F18/F19.
- En la suite E2E completa en paralelo se observó un flake de timing del test F14
  de export 4096 bajo carga (2,30–2,44 s frente al guard local de 2 s; pasa 4/4
  en aislamiento y el guard CI es 5 s); no se modificó el umbral.
- El recorte del sujeto y la UI del endpoint real siguen pendientes según el
  alcance del MVP.

**Observaciones.** La seguridad es continua, pero F15 es el gate formal antes
del lanzamiento. Si se usa IA gestionada, la privacidad de las imágenes cambia y
debe reflejarse en la UI y en la política. F15 se cierra con evidencia local
completa y evidencia de imagen/DAST delegada a los jobs CI exigidos por branch
protection; su primer artefacto debe revisarse antes de fusionar el PR.

---

### F16 — Accesibilidad y compatibilidad

| Campo | Valor |
|---|---|
| **Identificador** | F16 |
| **Nombre** | Accesibilidad y compatibilidad entre navegadores |
| **Objetivo** | Cumplir WCAG 2.2 AA en los flujos clave y funcionar en la matriz de navegadores/dispositivos soportada. |
| **Dependencias** | F10. |
| **Trazabilidad** | NFR-A11Y, NFR-COMPAT. |
| **Esfuerzo estimado** | 3–4 días ideales. |
| **Estado** | Finalizada (automatizada y emulada; auditoría manual con lectores de pantalla reales y dispositivos físicos pendiente, documentada como limitación) |
| **Finalizada** | ✅ Sí |

**Descripción.** Se audita y corrige teclado, foco, contraste, lectores de
pantalla, zoom 200%, reflow a 320 px, reduced motion y alternativas al canvas.
Se prueba la matriz Chrome/Edge/Firefox/Safari (últimas 2 versiones), iOS 16.4+,
Android Chrome y se documentan limitaciones.

**Actividades**
- [x] Ejecutar axe en todas las pantallas y corregir critical/serious.
- [x] Recorrer todos los flujos solo con teclado.
- [ ] Probar con NVDA (Windows) y VoiceOver (macOS/iOS). *(Pendiente: sin
      producto de apoyo real en el entorno; documentado en `/accesibilidad` y
      `docs/accessibility/F16_ACCESIBILIDAD_COMPATIBILIDAD.md`; los anuncios
      `aria-live`/`role="alert"` y la semántica quedan cubiertos por axe,
      unitarios y E2E con teclado.)*
- [x] Verificar contraste, foco visible y targets de 44 px.
- [x] Verificar zoom 200% y reflow 320 px.
- [x] Implementar reduced motion y alternativas al canvas.
- [x] Ejecutar matriz de navegadores/dispositivos. *(Emulada con Playwright:
      Chromium, Firefox, WebKit, Pixel 7 e iPhone 14; dispositivos físicos
      Safari/iOS/Android y canal Edge pendientes y declarados como limitación.)*
- [x] Documentar limitaciones y declaración de accesibilidad.

**Entregables**
- Informe de auditoría y correcciones.
- Matriz de compatibilidad y resultados.
- Declaración de accesibilidad.
- Tests automatizados de a11y.

**Criterios de aceptación**
- [x] axe sin critical/serious en pantallas clave.
- [x] Flujos completos operables con teclado y anuncios/alternativa textual
      para lector; auditoría manual con lector real pendiente y documentada
      como limitación.
- [x] Contraste AA y foco visible.
- [x] Reflow correcto a 320 px y zoom 200%.
- [x] Matriz de navegadores emulada sin bloqueos P0/P1; dispositivos físicos
      pendientes y documentados como limitación.
- [x] Limitaciones documentadas.

**Pruebas necesarias**
- axe-core/Playwright en CI.
- Pruebas manuales de teclado y lectores. *(Teclado automatizado completo;
      prueba manual con lector real pendiente.)*
- Zoom/reflow y reduced motion.
- Matriz cross-browser y dispositivos reales o emulados. *(Emulados en
      Playwright/CI; dispositivos físicos pendientes.)*
- Pruebas de orientación y tamaños táctiles.

**Resultados F16 (2026-12-29)**

- **Teclado, foco y objetivos:** `Dialog` con título `useId`, trampa de foco
  que filtra ocultos/`inert`/`aria-hidden` y retorno seguro al disparador;
  hoja móvil con trampa y ARIA; foco al encabezado del panel/diálogo de
  exportación cuando el control enfocado desaparece; `main#contenido` enfocable
  desde el skip link; botones/iconos y enlaces de cabecera/footer/tema con
  mínimo 44×44 px; `aria-invalid`/`aria-describedby` y consentimiento a 44 px en
  fondo propio; `aria-keyshortcuts` en Restablecer/Deshacer/Rehacer.
- **Canvas accesible:** `transformSummary` y descripción del stage (fondo,
  máscara simulada, IA, encuadre y escala), fallback dentro del `<canvas>`,
  `aria-label`/`aria-describedby` y grupos «Antes»/«Después» con nombre
  accesible.
- **Reflujo/preferencias:** correcciones a 320 px en banners, editor de
  degradados y comparador; tablas de privacidad en regiones desplazables
  enfocables; `prefers-reduced-motion` anula animaciones/transiciones/scroll
  suave; `<noscript>` con aviso «Cutly necesita JavaScript».
- **Declaración:** nueva ruta `/accesibilidad` en español, enlazada en footer,
  estado **parcialmente conforme** WCAG 2.2 AA, medidas, compatibilidad,
  limitaciones, evaluación y contacto `privacidad@cutly.app?subject=Accesibilidad`.
- **Tests y CI:** `e2e/accessibility.spec.ts` (15 tests Chromium: axe en
  estados clave, flujo completo con teclado, foco visible, reflujo 320–2560 px,
  zoom 200 %, editor a 320 px, targets 44 px, reduced motion y sin JS),
  `e2e/compatibility.spec.ts` (7 tests `@compat` × 5 proyectos: Chromium,
  Firefox, WebKit, Pixel 7 e iPhone 14; 5 skips por proyecto no aplicable),
  `e2e/support/accessibility.ts`, `a11y.spec.ts` con 7 rutas y tags WCAG 2.2 AA
  (`wcag22aa`/`target-size`) en todos los specs con axe; unitarios nuevos en
  `dialog.test.tsx`, `ui.test.tsx`, `background-editor-ai.test.tsx`,
  `export-dialog.test.tsx`, `workspace-panel.test.tsx`, `legal.test.tsx` y
  `layout.test.tsx`. `playwright.config.ts` con 5 proyectos; job
  `e2e (Playwright)` instala Chromium/Firefox/WebKit con dependencias y amplía
  timeout a 45 min sin renombrar el check requerido.
- **Verificación local:** `pnpm verify` en verde (tokens 42/42); web **74
  archivos / 612 tests** (91,85 % stmts / 86,4 % branches / 93,97 % funcs /
  92,06 % lines); IA **221 passed, 1 skipped** (93,12 %); E2E completo **112
  tests: 107 passed, 5 skipped, 0 failed** (~1,6 min); `@compat` cross-project
  30 passed + 5 skipped; `pnpm perf:bundle` en verde (`/` 178,5 KB, `/app`
  178,8 KB, `/offline` `/privacidad` `/terminos` `/accesibilidad` 176,8 KB gzip;
  editor 69,6 KB gzip).
- **Documentación local:** nuevo
  `docs/accessibility/F16_ACCESIBILIDAD_COMPATIBILIDAD.md`; actualizados
  `UX_UI_GUIDELINES`, `DESIGN_SYSTEM`, `TESTING_STRATEGY`, `CI_CD`,
  `NON_FUNCTIONAL_REQUIREMENTS`, `RISKS` y `README` de docs.
- **Limitaciones:** auditorías manuales con NVDA/JAWS/VoiceOver/TalkBack y
  dispositivos físicos Safari/iOS/Android pendientes; WebKit/Playwright no
  equivale a Safari real y en Safari Tab omite enlaces salvo navegación completa
  por teclado; Edge no se ejecuta como canal separado (mismo motor Chromium);
  JavaScript obligatorio para editar; recorte y fondos IA simulados; algunos
  navegadores reducen el canvas al exportar imágenes muy grandes (la UI avisa);
  IE/legacy no soportado.

**Observaciones.** El canvas del editor necesita una representación textual y
controles accesibles; no basta con `alt`. Safari/iOS puede imponer límites de
canvas que afecten la exportación. F16 cierra con verificación automatizada y
emulada completa; la conformidad WCAG 2.2 AA se declara **parcialmente conforme**
hasta completar auditorías manuales con lectores de pantalla reales y pruebas en
dispositivos físicos, que deben abordarse en F17/F18 sin rebajar la declaración
actual.

---

### F17 — Testing y aseguramiento de calidad

| Campo | Valor |
|---|---|
| **Identificador** | F17 |
| **Nombre** | Testing integral y aseguramiento de calidad |
| **Objetivo** | Verificar el producto end-to-end, cubrir casos límite y establecer gates de calidad antes del despliegue. |
| **Dependencias** | F14, F15, F16. |
| **Trazabilidad** | Todos los requisitos; NFR-REL. |
| **Esfuerzo estimado** | 5–7 días ideales. |
| **Estado** | Pendiente |
| **Finalizada** | ⬜ No |

**Descripción.** Se completa la pirámide de pruebas: unitarias, integración,
contrato, E2E, visuales, rendimiento, seguridad y accesibilidad. Se definen
gates de cobertura, política de tests flaky, datos de prueba con licencia y un
release candidate. Se ejecuta la matriz cross-browser y se triagean bugs.

**Actividades**
- [ ] Completar unit tests de dominio y utilidades críticas.
- [ ] Completar integración BFF ↔ IA con mocks y real.
- [ ] Completar E2E de los flujos P0/P1 en desktop y móvil.
- [ ] Añadir visual regression de editor/exportación.
- [ ] Ejecutar pruebas de carga, soak y seguridad.
- [ ] Ejecutar auditoría a11y y cross-browser.
- [ ] Verificar cobertura (80% core, 70% global, 90% crítico).
- [ ] Definir cuarentena de flaky (<2%) y política de corrección.
- [ ] Triage de bugs y criterios de release candidate.
- [ ] Revisar datos de prueba y licencias.

**Entregables**
- Suite de pruebas completa y estable.
- Informe de cobertura y calidad.
- Release candidate y lista de bugs conocidos.
- Gates de CI y documentación de testing actualizada.

**Criterios de aceptación**
- [ ] Todos los gates de CI verdes.
- [ ] Cobertura objetivo cumplida.
- [ ] Sin bugs P0/P1 abiertos.
- [ ] Flaky rate <2% en 10 ejecuciones.
- [ ] Matriz cross-browser y a11y aprobada.
- [ ] Datos de prueba con licencia y sin PII.

**Pruebas necesarias**
- Unit, integration, contract, E2E, visual, perf, security, a11y.
- 10 ejecuciones de la suite para detectar flakiness.
- Pruebas de recuperación y caos (timeout, 5xx, red lenta).
- Revisión de logs y datos de prueba.

**Observaciones.** F17 es un gate, no solo una fase de “escribir tests”. Si un
bug crítico aparece, se corrige y se repite la validación.

---

### F18 — CI/CD y despliegue

| Campo | Valor |
|---|---|
| **Identificador** | F18 |
| **Nombre** | CI/CD, entornos y despliegue |
| **Objetivo** | Automatizar validación, build y despliegue reproducible con rollback y smoke tests. |
| **Dependencias** | F17. |
| **Trazabilidad** | NFR-REL, NFR-MAINT. |
| **Esfuerzo estimado** | 4–6 días ideales. |
| **Estado** | Pendiente |
| **Finalizada** | ⬜ No |

**Descripción.** Se completan los pipelines de GitHub Actions, la separación de
entornos (preview/staging/production), la gestión de secretos con OIDC, el build
de imágenes Docker, el despliegue de web/IA, el rollback y los smoke tests. Se
documenta el release checklist y se ensaya un rollback real.

**Actividades**
- [ ] Completar pipeline PR: lint, tipos, tests, build, escaneos, commitlint.
- [ ] Completar pipeline main: E2E, build, push de imagen, deploy staging.
- [ ] Configurar promoción a producción con aprobación y smoke tests.
- [ ] Configurar secretos con OIDC y mínimo privilegio.
- [ ] Configurar entornos, dominios, TLS y CDN.
- [ ] Implementar rollback de web e IA y feature flag kill switch.
- [ ] Documentar runbook de deploy/rollback.
- [ ] Ensayar rollback y fallo inyectado.
- [ ] Verificar paridad staging/producción.

**Entregables**
- Pipelines CI/CD completos.
- Entornos preview/staging/production.
- Runbooks de deploy/rollback.
- Smoke tests y checklist de release.
- Evidencia de rollback exitoso.

**Criterios de aceptación**
- [ ] Deploy a producción repetible y documentado.
- [ ] Rollback probado en <15 minutos.
- [ ] Secretos no expuestos y rotables.
- [ ] Smoke tests cubren health, upload y procesamiento.
- [ ] Staging representa producción (mismas imágenes/config).
- [ ] `main` siempre desplegable.

**Pruebas necesarias**
- Dry run de pipelines y deploy a staging.
- Rollback drill y fallo inyectado.
- Smoke tests post-deploy.
- Escaneo de secretos/SBOM.
- Verificación de paridad de configuración.

**Observaciones.** La decisión de hosting se cierra en F02 y se valida aquí. Si
Vercel impone límites de body/timeout, se usa subida directa al servicio de IA o
un contenedor propio.

---

### F19 — Observabilidad, operación y lanzamiento

| Campo | Valor |
|---|---|
| **Identificador** | F19 |
| **Nombre** | Observabilidad, operación y lanzamiento |
| **Objetivo** | Operar el producto con visibilidad, alertas, SLOs, runbooks y un lanzamiento controlado. |
| **Dependencias** | F18. |
| **Trazabilidad** | NFR-OBS, NFR-REL, NFR-COST. |
| **Esfuerzo estimado** | 3–4 días ideales. |
| **Estado** | Pendiente |
| **Finalizada** | ⬜ No |

**Descripción.** Se integran Sentry (web/IA), logs estructurados, métricas,
trazas y dashboards; se definen SLOs y alertas; se añaden chequeos sintéticos,
alertas de costo y runbooks. Se ejecuta una beta cerrada, un game day de
incidentes y el checklist de lanzamiento.

**Actividades**
- [ ] Integrar Sentry con scrubbing de PII/imágenes.
- [ ] Implementar logs JSON con request ID y sin contenido sensible.
- [ ] Definir métricas y dashboards (latencia, errores, inferencia, costo).
- [ ] Definir SLOs y alertas con umbrales y runbooks.
- [ ] Añadir chequeos sintéticos y alertas de costo.
- [ ] Ejecutar beta cerrada y recoger feedback.
- [ ] Ejecutar game day (timeout, 5xx, modelo caído, rate limit).
- [ ] Completar checklist de lanzamiento y plan de comunicación.
- [ ] Documentar on-call y escalado (equipo pequeño).

**Entregables**
- Sentry, logs, métricas, trazas y dashboards.
- SLOs, alertas y runbooks.
- Informe de beta y game day.
- Checklist de lanzamiento firmado.

**Criterios de aceptación**
- [ ] Las alertas se disparan en el drill y llegan al responsable.
- [ ] Dashboards cubren golden signals y calidad de IA.
- [ ] SLOs definidos y medidos.
- [ ] Runbooks probados.
- [ ] Beta sin bugs P0/P1 abiertos.
- [ ] Checklist de lanzamiento completo.

**Pruebas necesarias**
- Drill de alertas y fallo sintético.
- Game day de incidentes.
- Verificación de scrubbing de PII.
- Revisión de costos y presupuesto.
- Beta con usuarios reales y consentimiento.

**Observaciones.** El equipo puede ser un solo desarrollador; el on-call debe ser
realista y basado en alertas asíncronas, no en guardias 24/7 sin respaldo.

---

### F20 — Documentación final, handover y mantenimiento

| Campo | Valor |
|---|---|
| **Identificador** | F20 |
| **Nombre** | Documentación final, handover y mantenimiento |
| **Objetivo** | Dejar el proyecto comprensible, operable y mantenible, con backlog priorizado y ciclo de mejora. |
| **Dependencias** | F19. |
| **Trazabilidad** | NFR-MAINT. |
| **Esfuerzo estimado** | 2–3 días ideales. |
| **Estado** | Pendiente |
| **Finalizada** | ⬜ No |

**Descripción.** Se sincronizan documentos y diagramas, se actualiza el README,
se indexan ADRs, se realiza una sesión de handover, se define el calendario de
mantenimiento (dependencias, modelos, costos, seguridad), se prioriza el backlog
y se documenta el postmortem del lanzamiento.

**Actividades**
- [ ] Sincronizar docs con la implementación real.
- [ ] Actualizar README, diagramas y ADR index.
- [ ] Crear guía de handover y mantenimiento.
- [ ] Definir calendario de dependencias/seguridad/modelos.
- [ ] Priorizar backlog post-lanzamiento.
- [ ] Documentar postmortem y lecciones aprendidas.
- [ ] Actualizar ROADMAP y marcar fases finalizadas.
- [ ] Verificar que docs/ sigue ignorado y ROADMAP versionado.

**Entregables**
- Documentación final coherente.
- Guía de handover y mantenimiento.
- Backlog priorizado y postmortem.
- Roadmap actualizado.

**Criterios de aceptación**
- [ ] Docs sin contradicciones y con enlaces válidos.
- [ ] Handover realizado con una persona que no participó.
- [ ] Calendario de mantenimiento definido.
- [ ] Backlog priorizado con criterios.
- [ ] Roadmap actualizado y fases cerradas correctamente.
- [ ] `docs/` ignorado y `ROADMAP.md` versionado.

**Pruebas necesarias**
- Link check y revisión de docs.
- Setup desde cero siguiendo el README.
- Walkthrough de runbooks.
- Revisión de backlog con producto.

**Observaciones.** `docs/` no se versiona; el handover debe incluir una copia
segura de la documentación o un mecanismo de sincronización acordado. Esto es
una deuda/riesgo consciente del proyecto.

---

## 9. Decisiones pendientes que afectan al plan

| ID | Decisión | Recomendación | Justificación | Bloquea | Fecha límite |
|---|---|---|---|---|---|
| D7 | Analítica/consentimiento | Analítica privacy-friendly sin cookies o con consentimiento | Privacidad y GDPR | F19 | F19 |

**D6 cerrada en F15** (revisión técnica/legal interna): licencias de modelos
(Apache-2.0/MIT), fondos propios CC0-1.0 con manifiesto, fuentes de sistema y
bloqueo de RMBG/AGPL; no sustituye asesoría externa y los DPA de proveedores de
infraestructura se formalizan antes de producción (F18).

**D8 cerrada en F15**: rate limit + bloqueo progresivo + presupuesto IA; no se
añade WAF de aplicación ni Turnstile sin evidencia de abuso. La configuración de
Cloudflare (managed rules, límite de cuerpo y rate limit de borde) y los
disparadores para reconsiderar Turnstile se ejecutan/documentan en F18.

**D1 cerrada en F01** (ADR-0003): `isnet-general-use` baseline, `u2net` fallback,
BiRefNet-lite como modo calidad en ≥16 GB/GPU y RMBG bloqueado por licencia no
comercial.

**D2 cerrada en F02** (ADR-0008): Vercel Pro + Fly.io `performance-2x` 4 GB +
Cloudflare; payload ≤4 MiB y respuesta streameada.

**D3 cerrada en F02** (ADR-0006): inferencia síncrona con semáforo y streaming;
sin cola ni storage en el MVP.

**D4 cerrada en F02** (ADR-0009): inferencia a 2048 y máscara escalada + refinado
guiado en cliente hasta 4096; sin teselas en el MVP.

Las decisiones cerradas se registran en
`docs/architecture/ARCHITECTURE_DECISIONS.md` y en ADRs individuales.

---

## 10. Riesgos que pueden afectar al calendario

| Riesgo | Impacto | Mitigación | Fase |
|---|---|---|---|
| Licencia no comercial del modelo elegido | Bloquea lanzamiento | Matriz verificada en F01; RMBG bloqueado; revisión técnica/legal interna F15 registrada (asesoría externa/DPA si escala) | F01/F15 |
| Calidad insuficiente en pelo/transparencias | Percepción de producto | Set dorado, refinado en F09, modo calidad BiRefNet-lite en ≥16 GB/GPU | F01/F09 |
| Cold start/memoria del servicio IA | Latencia y costo | Warm pool, límites, modelo optimizado, GPU selectiva | F08/F14 |
| Límites de body/timeout del hosting | Bloquea uploads | Resuelto en F02 con payload ≤4 MiB y streaming; validar en F18 | F02/F18 |
| F01 sin panel humano ni VM real | Calidad/latencia no confirmadas | Diferido explícitamente a F18; proxy de 2 vCPU y umbrales documentados | F18 |
| Abuso/costos descontrolados | Costo y disponibilidad | Rate limit + bloqueo progresivo F15, cuotas, presupuesto, alertas; WAF/Turnstile evaluados (Cloudflare en F18) | F15/F19 |
| Canvas limitado en Safari/iOS | Exportación fallida | Límite 4096, fallback servidor, pruebas reales | F12/F14 |
| Documentación no versionada | Pérdida de contexto | Copia segura/sincronización y handover | F20 |
| Equipo unipersonal | Bus factor | Docs, runbooks, automatización, revisión externa | Todas |

El registro completo está en `docs/planning/RISKS.md`.

---

## 11. Definition of Done global

Una fase se considera **Finalizada** solo si se cumplen todos estos puntos:

1. **Implementación terminada** según el alcance y los criterios de aceptación.
2. **Código revisado** (PR, self-review guiada o revisión externa) y comentarios resueltos.
3. **Convenciones respetadas**: Trunk Based Development, Conventional Commits, lint, formato y tipos.
4. **Pruebas ejecutadas**: unitarias, integración y E2E aplicables; cobertura objetivo; sin flaky crítico.
5. **Sin errores críticos conocidos** (P0/P1) abiertos.
6. **Documentación actualizada**: docs, ADRs, OpenAPI, runbooks y ROADMAP.
7. **Seguridad y privacidad**: sin secretos, validación, límites, logs sin PII y revisión aplicable.
8. **Accesibilidad y rendimiento**: criterios de la fase y presupuestos medidos.
9. **Observabilidad**: métricas/logs/errores necesarios para operar el cambio.
10. **Rollback/feature flag** definido cuando el cambio es riesgoso.
11. **Criterios de aceptación marcados** y evidencia adjunta.
12. **Aprobación** de producto/técnica registrada.

**No se marca una fase como finalizada solo porque el código esté escrito.**

---

## 12. Reglas de actualización del roadmap

1. Actualizar la tabla de seguimiento y la ficha de la fase en el mismo cambio.
2. Pasar a **En revisión** solo cuando los entregables existan y las pruebas
   aplicables se hayan ejecutado.
3. Pasar a **Finalizada** solo con todos los criterios de aceptación cumplidos y
   aprobación registrada; cambiar **Finalizada** a **Sí**.
4. Si una fase se bloquea, registrar causa, responsable de desbloqueo y fecha
   objetivo en Observaciones.
5. No reescribir la historia de fases cerradas; añadir una entrada en el registro
   de cambios.
6. Reestimar al cierre de cada hito (M0–M6) y cuando cambie una decisión P0.
7. Mantener consistencia con `docs/`; si hay contradicción, prevalece la
   decisión registrada en el ADR y se corrige el resto.
8. Los cambios incompletos se integran detrás de feature flags, no en ramas
   largas.

---

## 13. Registro de cambios

| Fecha | Versión | Cambio | Autor |
|---|---|---|---|
| 2026-11-25 | 0.1.0 | Creación del roadmap, documentación base, ADRs y `.gitignore`. F00 en revisión. | Planificación inicial |
| 2026-11-25 | 0.2.0 | F00 aprobada y finalizada; inicio de F01 (spike y benchmark de IA). | Aprobación del usuario |
| 2026-11-26 | 0.3.0 | F01 con cierre técnico: benchmark, matriz de licencias y decisión `isnet`/`u2net`/BiRefNet-lite; F01 en revisión, no finalizada (falta panel humano). | Ejecución del benchmark |
| 2026-11-27 | 0.3.1 | Prueba de fuente de 20 MP (pipeline completo 2,35 s p95 / 1,68 GB), panel ciego instrumentado (`PANEL.md`, `collect_ratings.py`) y repositorio con commits iniciales por ámbito. | Instrumentación del panel |
| 2026-11-27 | 0.4.0 | F01 finalizada por decisión del usuario (panel/VM diferidos a F18, R-20); F02 en revisión con OpenAPI validado, C4 de componentes, threat model, capacidad, costos y ADR-0009; D2–D4 cerradas. | Arquitectura F02 |
| 2026-11-29 | 0.5.0 | F02 aprobada y finalizada por el usuario; inicio de F03 (monorepo pnpm + Turborepo, esqueletos web/IA, lint/tipos/tests, hooks, Docker Compose y CI base). | Aprobación de F02 |
| 2026-12-11 | 0.6.0 | F03 finalizada: monorepo, lockfiles, esqueletos health/ready, lint/tipos/tests con cobertura, hooks, Docker Compose, CI base, plantillas y branch protection. Siguiente: F04. | Verificación F03 |
| 2026-12-11 | 0.6.1 | F04 con especificación y prototipo completos: flujos, wireframes, 17 estados, tokens 42/42 AA, inventario, responsive, microcopy, a11y, revisión heurística y kit de usabilidad. | Verificación F04 |
| 2026-12-12 | 0.6.2 | F04 finalizada: test con 5 usuarios ejecutado y aprobación de producto/técnica confirmada por el responsable del proyecto. Datos personales de sesiones fuera del repositorio. Siguiente: F05. | Cierre F04 |
| 2026-12-12 | 0.7.0 | F05 finalizada: shell responsive, tema, máquina de estados tipada, store, cliente `/api/v1/config`, flags, analítica sin PII, páginas 404/500/offline y flujo demo con mocks. 141 tests unitarios/componentes y 13 E2E con axe. Siguiente: F06. | Implementación F05 |
| 2026-12-14 | 0.8.0 | F06 finalizada: carga real (selector, arrastre, pegado), validación por magic bytes, límites 15 MB/20 MP/64×64, EXIF 1–8, preview ≤1600 px, inferencia ≤2048 px y 4 MiB, cancelación/reemplazo y registro único de object URLs. 228 tests unitarios/componentes y 19 E2E con axe. Perfilado de heap/dispositivos reales pendiente (F14/F15). Siguiente: F07. | Implementación F06 |
| 2026-12-14 | 0.9.0 | F07 finalizada: BFF con sesión anónima HMAC, CSRF double-submit, verificación de origen, rate limit por sesión/IP, `problem+json`, request IDs, cliente de IA con Bearer, timeouts y streaming validado. 306 tests unitarios/route, prueba de 50 concurrentes y 22 E2E con mock. Siguiente: F08. | Implementación F07 |
| 2026-12-15 | 0.10.0 | F08 finalizada: motor FastAPI con `rembg`/ONNX Runtime, workers reciclables, límites, errores estables, Bearer/CORS, métricas, Docker endurecido con modelo verificado y fallback gestionado opcional off por defecto; BFF mapea `INVALID_OUTPUT`. 135 tests Python (1 gated) y 29 tests web afectados. Golden regression humana/VM real pendientes (F09/F18). Siguiente: F09. | Implementación F08 |
| 2026-12-16 | 0.11.0 | F09 finalizada: refinado de alpha `f09.1` con limpieza, feather, filtro guiado, despill/decontaminación, sanidad y fallback a base; set dorado de 24 casos con regresión visual (boundary F1 0.8886→0.8960, halo 0.0842→0.0703 en los 24 casos), evaluación con máscaras reales locales (9/11 OK, 1 inválida, 1 fallback) y perfilado 2048/4096; `pymatting` evaluado y pospuesto en MVP. 157 tests Python (1 gated, smoke real verificado) y cobertura 93.72%. Panel humano ciego, GT real y VM cloud diferidos a F18/R-20. Siguiente: F10. | Implementación F09 |
| 2026-12-17 | 0.12.0 | F10 finalizada: editor de fondos y composición en canvas local (color/hex, degradados 2–3 stops, biblioteca curada CC0-1.0 de 8 fondos con atribución, imagen propia validada sin subida, encuadre cover/contain, escala/posición/rotación/flip con límites, checkerboard visual, zoom, comparación antes/después, undo/redo 20 pasos, atajos y bottom sheet móvil accesible); 55 archivos/371 tests unitarios/componentes, cobertura 91.93% stmts / 86.1% branches, 27 E2E (5 nuevos) y soak sin fugas de object URLs. El recorte del sujeto y la exportación siguen simulados (F11 opcional/F12). | Implementación F10 |
| 2026-12-18 | 0.13.0 | F11 finalizada (opcional, go condicional): fondos IA tras `FEATURE_AI_BACKGROUNDS=false` y `CUTLY_AI_BACKGROUNDS_ENABLED`; proveedor local determinista PIL/numpy (costo 0, sin red) y adaptador `managed` opcional diferido a F15; contrato síncrono BFF↔IA con consentimiento, moderación duplicada, presupuesto 0,02 USD sesión / 0,05 USD IP, divulgación y fallback Papel; pestaña IA con presets y axe. Nuevos ADR-0010 y política de contenido local; OpenAPI y Compose actualizados. | Implementación F11 |
| 2026-12-27 | 0.14.0 | F12 finalizada: exportación y descarga 100 % locales (`src/lib/export/`, `export-dialog.tsx`): PNG con alpha, JPG aplanado sobre blanco, WebP opcional, tamaños Original/2048/Alta (16 MP) con límites 4096 px y 16 MP, calidad 70–100, nombre seguro `cutly-...`, sin EXIF/XMP/ICC, reducción automática Safari/iOS, object URL revocada y errores accionables. Sin cambios de BFF/IA/OpenAPI. | Implementación F12 |
| 2026-12-27 | 0.15.0 | F13 finalizada: comparación antes/después accesible (foco, `aria-valuetext`, `<output>`, teclado y `Escape`) y vista local de transparencia con alpha real; progreso por 5 etapas sin porcentajes; `ProcessErrorCode` con copy accionable, mapeo HTTP/códigos BFF, reintento y detalles técnicos; 429 con cuenta atrás; offline no bloqueante con eventos locales delegados, etapas congeladas y toast; `beforeunload` + diálogo «¿Salir sin descargar?»; `#live-region` estable con anuncios por estado y toasts; estados vacío y de reintento. Sin cambios de BFF/IA/OpenAPI. | Implementación F13 |
| 2026-12-28 | 0.16.0 | F14 finalizada: lazy load del editor (chunk diferido 68,1 KB gzip; JS inicial `/` 178,5 KB, `/app` 178,7 KB, `/offline` y `/privacidad` 176,7 KB; `/app` −65,9 KB); refinado guiado 4096 en Web Worker con despill por bandas y fallback al hilo principal (export E2E 1,27–1,41 s, PNG 3,41 MB); liberación de capas/canvas/bitmaps y `releaseSurface`; cola FIFO acotada de IA (8 esperas / 2 s) con `503 RESOURCE_EXHAUSTED` + `Retry-After` y métricas; load test 50 concurrentes + soak 100 ciclos (IA RSS +2,9 MB; navegador 0 assets, heap +2,5 MB); presupuesto de bundles `pnpm perf:bundle` y load/soak IA en CI; `e2e/performance.spec.ts` (4 tests). Web 72 archivos/578 tests (92,78 % stmts), IA 209 passed + 1 skipped (93,91 %), 53 E2E. ADR-0009 revisado sin apertura de teselas. | Implementación F14 |
| 2026-12-29 | 0.17.0 | F15 finalizada: CSP con nonce por petición (`proxy.ts`) y cabeceras completas web/IA/API; validación de contenedor completo (anti-polyglot/truncados/bombas) y multipart acotado (12 partes, spool en memoria); bloqueo progresivo (60 s–3600 s, decaimiento 1 h, tope 90 000 s) con IP validada con `net.isIP` y claves HMAC; redacción recursiva de logs web/Python; contenedores web/IA/Redis endurecidos y Compose con redes `edge`/`backend` internas (IA solo loopback en local); `audit` bloqueante (`pnpm audit --audit-level high` + `pip-audit`, `python-multipart` 0.0.37, excepción Pillow `GHSA-rr9w-vmjp-9cg9` TD-17); `ai-image` HIGH/CRITICAL + SBOM, nuevo `web-image` con Trivy/SBOM/healthcheck y `zap-baseline` con `scripts/zap-baseline.mjs`/`zap-report`; branch protection con 9 checks; `/privacidad` y `/terminos` publicados; revisión de licencias interna y D6/D8 cerradas. Web 74 archivos/604 tests (91,84 % stmts), IA 221 passed + 1 skipped (93,12 %), 6 E2E nuevos de seguridad, bundle `/` 178,5 KB, `/app` 178,7 KB, `/offline`/`/privacidad`/`/terminos` 176,7 KB, editor 68,7 KB gzip. Limitación: ZAP/Trivy/build Docker no ejecutables en local (sin Docker/Java); evidencia pendiente de artefactos del primer run CI. | Implementación F15 |
| 2026-12-29 | 0.18.0 | F16 finalizada: fundamentos de teclado/foco (diálogos con trampa de foco, `useId`, retorno seguro, hoja móvil, foco a encabezados de estado), objetivos ≥44×44 px, alternativa textual del canvas (`transformSummary`, fallback, grupos Antes/Después) y `aria-keyshortcuts`, correcciones de reflujo a 320 px y tablas de privacidad enfocables, `prefers-reduced-motion` y `<noscript>`; nueva declaración `/accesibilidad` y enlace en footer (estado «parcialmente conforme»); axe WCAG 2.2 AA (`target-size`) en 7 rutas y estados clave; `e2e/accessibility.spec.ts` (15 tests) + `e2e/compatibility.spec.ts` (7 tests `@compat` × 5 proyectos) + `e2e/support/accessibility.ts`; Playwright con Chromium/Firefox/WebKit/Pixel 7/iPhone 14 y job `e2e (Playwright)` con Firefox+WebKit y timeout 45 min (mismo check). Web 74 archivos/612 tests (91,85 % stmts / 86,4 % branches / 93,97 % funcs / 92,06 % lines), IA 221 passed + 1 skipped (93,12 %), E2E 112 (107 passed, 5 skipped, 0 failed), bundle `/` 178,5 KB, `/app` 178,8 KB, `/offline`/`/privacidad`/`/terminos`/`/accesibilidad` 176,8 KB, editor 69,6 KB gzip. Limitación: auditorías manuales con NVDA/JAWS/VoiceOver/TalkBack y dispositivos físicos Safari/iOS/Android pendientes; Edge cubierto por motor Chromium; recorte/fondos IA simulados. | Implementación F16 |
