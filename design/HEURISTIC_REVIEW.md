# Revisión heurística y de consistencia — F04

> **Estado:** revisión interna completada y **aprobación formal confirmada por la
> persona responsable del proyecto el 2026-12-12**.
> **Fecha de revisión:** 2026-12-11
> **Alcance:** 17 estados del prototipo, desktop y móvil, temas claro/oscuro.
> **Método:** inspección heurística (Nielsen) + comprobación WCAG 2.2 AA +
> revisión de consistencia con límites técnicos de F01/F03.

## 1. Resumen

El prototipo cubre el flujo completo y los estados de recuperación sin dejar
callejones sin salida. La jerarquía visual es clara, el acento lima se usa como
fondo con tinta oscura y la comparación antes/después es honesta.

Se encontraron **5 problemas corregidos durante la revisión** y **4 cuestiones
abiertas** que no bloquean F04 pero deben resolverse en F05/F15. No se encontraron
problemas de severidad 4 (bloqueantes) en el prototipo tras las correcciones.

| Severidad | Encontrados | Corregidos | Abiertos |
| --------- | ----------- | ---------- | -------- |
| 4         | 0           | 0          | 0        |
| 3         | 2           | 2          | 0        |
| 2         | 3           | 3          | 0        |
| 1         | 4           | 0          | 4        |

> Esta tabla refleja la revisión interna del prototipo. El test con 5 personas se
> ejecutó y quedó confirmado en `USABILITY_TEST_KIT.md`.

## 2. Fortalezas

1. **Propuesta clara en la landing:** titular, subtítulo, límites y dropzone
   aparecen antes de cualquier decisión.
2. **Un solo camino principal:** subir → quitar fondo → editar → descargar, sin
   registro ni pasos laterales.
3. **Errores que conservan el trabajo:** error de proceso, rate limit y archivo
   inválido mantienen la imagen y ofrecen salida.
4. **Progreso honesto:** cinco etapas reales, sin porcentajes inventados, con
   cancelación que conserva la imagen.
5. **Comparación accesible:** el tirador tiene equivalente de teclado y no altera
   la composición.
6. **Privacidad visible:** aviso breve en la landing y diálogo informativo que no
   bloquea el flujo.
7. **Temas claro/oscuro con contraste medido:** 42/42 pares AA.
8. **Móvil con bottom sheet coherente:** el panel no tapa la composición de forma
   permanente y el foco queda atrapado.

## 3. Hallazgos corregidos

### H-01 · Descargar disponible antes de recortar

- **Heurística:** consistencia y prevención de errores.
- **Severidad:** 3.
- **Observación:** el botón «Descargar» del header estaba disponible en el estado
  «Lista», antes de quitar el fondo. Un usuario podía abrir el diálogo de
  exportación y completar una descarga sin recorte, rompiendo la promesa del
  flujo.
- **Corrección:** el header oculta «Descargar» hasta que hay resultado; el diálogo
  comprueba el estado y, si se invoca por otra vía, explica «Primero quita el fondo
  para descargar la imagen.».
- **Estado:** resuelto y cubierto por el recorrido automatizado.

### H-02 · Foco del error de archivo en el título

- **Heurística:** visibilidad del estado y control del usuario.
- **Severidad:** 3.
- **Observación:** al mostrar un archivo inválido, el foco iba al encabezado del
  error. La persona debía tabular para llegar a «Elegir otro», la única acción de
  recuperación.
- **Corrección:** el foco va directamente al botón de recuperación; el título se
  anuncia por `role="alert"` y por la región viva.
- **Estado:** resuelto.

### H-03 · Bottom sheet separado del borde inferior

- **Heurística:** correspondencia con el mundo real / estética.
- **Severidad:** 2.
- **Observación:** en móvil, el sheet quedaba ~30 px por encima del borde inferior
  por una regla de posicionamiento, dejando una franja extraña y reduciendo el
  área útil.
- **Corrección:** `top: auto` + `bottom: 0`; el sheet se ancla al borde y respeta
  la safe area.
- **Estado:** resuelto y verificado a 390×844.

### H-04 · Tabs del editor en dos filas en desktop

- **Heurística:** consistencia y eficiencia.
- **Severidad:** 2.
- **Observación:** los 5 tabs no cabían en el panel de 384 px y hacían wrap,
  rompiendo la lectura de una sola fila.
- **Corrección:** tipografía de 11 px, padding y gap reducidos; siguen siendo
  legibles y con target ≥ 34 px de alto, y el foco se mantiene visible.
- **Estado:** resuelto.

### H-05 · Jerga «alpha» en la UI

- **Heurística:** coincidencia entre el sistema y el mundo real.
- **Severidad:** 2.
- **Observación:** «PNG con alpha», «Alpha opcional» y «Sí (alpha)» usaban un
  término técnico que no todo el mundo entiende.
- **Corrección:** se sustituye por «transparencia» en todo el copy visible.
- **Estado:** resuelto.

## 4. Hallazgos abiertos (no bloqueantes)

### H-06 · Falta enlace a la política completa en el diálogo de privacidad

- **Heurística:** ayuda y documentación.
- **Severidad:** 1.
- **Observación:** el diálogo explica el tratamiento, pero no enlaza a la política
  completa. En F04 los textos legales son placeholder.
- **Recomendación:** añadir «Leer la política completa» cuando F15 entregue el
  texto definitivo, manteniendo el diálogo como resumen.
- **Estado:** abierto, planificado para F15.

### H-07 · La biblioteca de fondos necesita licencia y atribución reales

- **Heurística:** transparencia.
- **Severidad:** 1.
- **Observación:** las tarjetas muestran «CC0 · Cutly» como demostración. En
  producto, la licencia y la atribución deben ser verificables.
- **Recomendación:** cada asset de la biblioteca debe tener licencia, autor y
  enlace; la UI debe mostrar la atribución antes de exportar.
- **Estado:** abierto, F06/F10.

### H-08 · Falta medir con lectores de pantalla reales

- **Heurística:** accesibilidad.
- **Severidad:** 1 (riesgo, no defecto confirmado).
- **Observación:** la estructura y los anuncios están implementados, pero no se
  ha probado con VoiceOver/NVDA.
- **Recomendación:** sesión de accesibilidad en F05; corregir orden de anuncios o
  nombres si aparecen.
- **Estado:** abierto, F05/F14.

### H-09 · Dependencia de `dialog`, `inert` y `dvh`

- **Heurística:** compatibilidad.
- **Severidad:** 1.
- **Observación:** el prototipo se apoya en APIs modernas. En navegadores antiguos
  el comportamiento puede degradar.
- **Recomendación:** definir la matriz mínima en F05 y añadir fallback si el
  soporte real lo exige.
- **Estado:** abierto, F05.

## 5. Revisión por heurística

| Heurística                        | Valoración | Nota                                                                  |
| --------------------------------- | ---------- | --------------------------------------------------------------------- |
| 1. Visibilidad del estado         | ✅         | Estado textual, etapas, spinners y región viva.                       |
| 2. Coincidencia con el mundo real | ✅         | Copy en español, «transparencia», sin jerga.                          |
| 3. Control y libertad             | ✅         | Cancelar, volver, cerrar, deshacer/rehacer, salir confirmado.         |
| 4. Consistencia y estándares      | ✅         | Mismos nombres y posiciones; tokens únicos.                           |
| 5. Prevención de errores          | ✅         | Límites antes de subir, confirmación al salir, guardas de estado.     |
| 6. Reconocimiento vs. recuerdo    | ✅         | Acciones visibles; no se exige memorizar nada.                        |
| 7. Flexibilidad y eficiencia      | 🟡         | Bien para el flujo único; atajos solo de teclado, sin power features. |
| 8. Estética y diseño minimalista  | ✅         | Una acción principal por pantalla; sin ruido.                         |
| 9. Recuperación de errores        | ✅         | Mensajes accionables y trabajo conservado.                            |
| 10. Ayuda y documentación         | 🟡         | FAQ y privacidad suficientes; falta política legal real.              |

## 6. Consistencia con límites técnicos

| Límite / decisión      | Comprobación                                                  |
| ---------------------- | ------------------------------------------------------------- |
| Formatos JPG/PNG/WebP  | Copy y `accept` coinciden.                                    |
| Peso ≤ 15 MB           | Copy en landing, dropzone, FAQ y error.                       |
| Resolución ≤ 20 MP     | Copy en landing y FAQ.                                        |
| Exportación ≤ 16 MP    | Opción «Alta (16 MP)»; no se muestra «4096 px».               |
| Progreso por etapas    | 5 etapas; sin porcentajes inventados.                         |
| Sin cuentas            | No hay login, email ni formulario de registro.                |
| Sin retención          | Copy y diálogo de privacidad coherentes.                      |
| Acento lima como fondo | Todos los botones primarios usan `action-ink` sobre `action`. |
| Temas claro/oscuro     | Ambos medidos; toggle explícito y preferencia del sistema.    |

## 7. Revisión visual

| Aspecto               | Resultado                                                                |
| --------------------- | ------------------------------------------------------------------------ |
| Jerarquía tipográfica | Clara: display → h1 → h2 → body → caption.                               |
| Densidad              | Aire suficiente; el panel no se siente apretado.                         |
| Alineación            | Grid consistente; stage y panel alineados en desktop.                    |
| Checkerboard          | Solo preview, contraste suficiente, no se exporta.                       |
| Estados de selección  | Borde + check + nombre, no solo color.                                   |
| Dark mode             | Superficies y bordes coherentes; sin texto ilegible.                     |
| Móvil                 | Barra inferior clara; sheet cubre la barra y se cierra con backdrop/Esc. |
| Diálogos              | Acciones seguras primero; sin scroll horizontal.                         |
| Iconografía           | Trazo consistente, decorativa con `aria-hidden`.                         |

## 8. Recomendaciones para F05

1. Implementar las guardas de estado como máquina de estados tipada, no como
   comprobaciones dispersas.
2. Convertir los anuncios de `ANNOUNCEMENTS` en un módulo de accesibilidad
   testeable.
3. Añadir tests de regresión para: exportar antes de recortar, foco en error,
   sheet móvil y tabs.
4. Resolver H-06 y H-07 cuando existan textos/asset definitivos.
5. Planificar la prueba con lector de pantalla y la matriz de navegadores.
6. No introducir componentes nuevos sin actualizar `COMPONENT_INVENTORY.md`.

## 9. Veredicto

**Revisión heurística interna: favorable para continuar a F05.** El prototipo
cumple los objetivos de claridad, recuperación y accesibilidad estructural, y los
hallazgos bloqueantes detectados se corrigieron.

**Aprobación formal de producto y técnica: CONFIRMADA.** La persona responsable
del proyecto registró el 2026-12-12 que la revisión de producto/ingeniería y el
test con 5 usuarios se completaron, y que los hallazgos críticos quedaron
resueltos o registrados. La revisión con lector de pantalla real no forma parte de
esta firma y sigue planificada para F05/F14.

| Ámbito                   | Registrado por           | Fecha      | Decisión          |
| ------------------------ | ------------------------ | ---------- | ----------------- |
| Producto y técnica (F04) | Responsable del proyecto | 2026-12-12 | Aprobada          |
| Test con 5 usuarios      | Responsable del proyecto | 2026-12-12 | Ejecutado         |
| Lector de pantalla real  | —                        | —          | Pendiente F05/F14 |
