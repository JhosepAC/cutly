# F04–F05 — UX/UI, design system y shell

> **Estado:** **F04 y F05 finalizadas.** F04 dejó especificación, prototipo y
> tokens; F05 implementó el shell y la máquina de estados con mocks. Test con 5
> usuarios y aprobación de producto/técnica confirmados el **2026-12-12**.
> **Fecha:** 2026-12-12
> **Trazabilidad:** FR-UI, FR-U, FR-ED, FR-EX, FR-SYS, NFR-A11Y, NFR-COMPAT.

Esta carpeta contiene los entregables versionados de F04 y la documentación de
implementación de F05: flujos, wireframes, prototipo navegable, tokens,
inventario de componentes, microcopy, especificación responsive, anotaciones de
accesibilidad, material de validación y contrato de la máquina de estados.

## Contenido

| Documento                                                        | Qué contiene                                                            |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [`WIREFRAMES.md`](./WIREFRAMES.md)                               | Mapa de estados, wireframes desktop/móvil y transiciones.               |
| [`STATE_MACHINE.md`](./STATE_MACHINE.md)                         | Implementación F05: estados, eventos, store, mocks y pruebas.           |
| [`COMPONENT_INVENTORY.md`](./COMPONENT_INVENTORY.md)             | Componentes, variantes, estados y contrato de accesibilidad.            |
| [`RESPONSIVE_SPEC.md`](./RESPONSIVE_SPEC.md)                     | Breakpoints, reflow, zoom 200 %, targets y comportamiento por viewport. |
| [`ACCESSIBILITY_ANNOTATIONS.md`](./ACCESSIBILITY_ANNOTATIONS.md) | Criterios WCAG 2.2 AA, contraste medido, teclado, foco y lectores.      |
| [`MICROCOPY.md`](./MICROCOPY.md)                                 | Copy canónico en español para todos los estados y acciones.             |
| [`USABILITY_TEST_KIT.md`](./USABILITY_TEST_KIT.md)               | Kit y cierre de ejecución del test con 5 usuarios.                      |
| [`HEURISTIC_REVIEW.md`](./HEURISTIC_REVIEW.md)                   | Revisión heurística y de consistencia del prototipo.                    |
| [`DECISIONS.md`](./DECISIONS.md)                                 | Decisiones de diseño y cuestiones abiertas.                             |
| [`tokens/tokens.json`](./tokens/tokens.json)                     | Fuente única de verdad de tokens y comprobaciones de contraste.         |
| [`tokens/tokens.css`](./tokens/tokens.css)                       | Implementación CSS de los tokens, temas claro/oscuro y reduced motion.  |
| [`prototype/index.html`](./prototype/index.html)                 | Prototipo navegable de alta fidelidad con los 17 estados.               |

## Cómo revisar el prototipo

El prototipo es HTML/CSS/JS estático y autocontenido. No necesita build ni
dependencias:

1. Abre `design/prototype/index.html` en un navegador moderno, o
2. sirve la raíz del repo y entra en `/design/prototype/index.html`.

La barra superior **no forma parte de la UI de producto**. Permite saltar entre
estados, activar/desactivar el flag de fondo IA y reiniciar la demo. El retrato
es un SVG ilustrativo: la fotografía definitiva se elige en F05.

Atajos del prototipo:

- `Tab` / `Shift+Tab`: recorrido de foco.
- `Enter` / `Espacio`: activar controles.
- `Escape`: cerrar diálogos y bottom sheet.
- Flechas, `Inicio` / `Fin`: tabs y sliders.
- `Ctrl/Cmd+Z` y `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y`: deshacer/rehacer.

## Comprobaciones automatizadas

```bash
pnpm design:check:tokens      # contraste WCAG de los 42 pares declarados
pnpm design:check:prototype   # 17 estados, 3 viewports, reflow 200 %, a11y, diálogos y teclado
pnpm design:check             # ambas
```

La comprobación del prototipo usa el Chromium ya instalado por Playwright en
`apps/web` (`pnpm --filter @cutly/web exec playwright install chromium`). No
añade dependencias.

Resultado de referencia (2026-12-11):

- Tokens: **42/42** comprobaciones de contraste OK en 2 temas.
- Prototipo: **155/155** comprobaciones OK, sin errores de consola.

## Límites explícitos de esta fase

- **Test con 5 usuarios:** ejecutado y confirmado por la persona responsable del
  proyecto. Los datos personales de las sesiones no se guardan en el repositorio;
  el cierre está en `USABILITY_TEST_KIT.md`.
- **Aprobación de producto/técnica:** confirmada el 2026-12-12. Registro en
  `HEURISTIC_REVIEW.md`.
- El prototipo usa un retrato SVG de demostración, no fotografía real. La
  fotografía definitiva se elige en F05.
- F05 implementa las primitivas, layout, feedback y estados del inventario. Los
  tabs completos, `RadioCard`, `CompareSlider` avanzado y el editor real se
  completan en F06+.
- La medición con lector de pantalla real y la matriz completa de navegadores
  (Safari/iOS/Firefox) siguen pendientes para F14/F15.
- La integración de tokens es manual; la generación automática desde
  `tokens.json` sigue abierta.

## Reglas de trabajo

- `design/tokens/tokens.json` es la fuente de verdad; `tokens.css` se mantiene
  sincronizado a mano en F04.
- El acento lima se usa como **fondo con tinta oscura**, nunca como texto sobre
  blanco.
- El copy de producto va en español neutro y vive en `MICROCOPY.md`.
- No se comunican estados solo con color: siempre hay texto, icono o forma.
- Cualquier cambio visual debe pasar `pnpm design:check` y actualizar el
  historial del documento afectado.
