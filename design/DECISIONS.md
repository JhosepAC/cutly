# Decisiones de diseño — F04

> **Formato:** registro ligero de decisiones (ADR) para que F05 no tenga que
> reconstruir el porqué.
> **Fecha:** 2026-12-11
> **Estado:** decisiones de F04 cerradas salvo las marcadas como abiertas.

## Convenciones

- **Contexto:** situación que obliga a decidir.
- **Decisión:** qué se hace.
- **Consecuencias:** qué se gana, qué se sacrifica y qué queda pendiente.
- **Estado:** aceptada, sustituida o abierta.

---

## D-01 · Estética de estudio fotográfico con acento lima

**Contexto.** Cutly compite con herramientas genéricas de recorte. Necesita una
identidad reconocible sin depender de fotografía real en F04.

**Decisión.** Dirección visual de estudio fotográfico neutro: fondos claros,
tipografía geométrica, mucho aire y un acento lima (`#C6F24E`) usado como **fondo
con tinta oscura**, nunca como texto sobre blanco.

**Consecuencias.**

- El lima da energía y contraste sin romper AA (14,84:1 con `action-ink`).
- Se evita el típico degradado morado/azul de herramienta IA.
- La fotografía final se elige en F05; el prototipo usa un retrato SVG.

**Estado:** aceptada.

---

## D-02 · Copy en español neutro

**Contexto.** El producto se documenta y se prueba en español; el equipo es
hispanohablante.

**Decisión.** Todo el copy de producto va en español neutro, con tuteo y sin
regionalismos fuertes. Los términos técnicos se traducen cuando existe equivalente
claro («transparencia», no «alpha»).

**Consecuencias.**

- Un único idioma en F04; la internacionalización se reevalúa con demanda real.
- `MICROCOPY.md` es la fuente canónica.
- Los textos legales definitivos llegan en F15.

**Estado:** aceptada.

---

## D-03 · Prototipo estático autocontenido, sin dependencias

**Contexto.** F04 debe entregar un prototipo navegable revisable sin montar la app
ni instalar un stack nuevo.

**Decisión.** El prototipo es HTML/CSS/JS estático bajo `design/prototype/`, sin
build, sin framework y sin dependencias de runtime. Se sirve con cualquier servidor
estático o se abre directamente.

**Consecuencias.**

- Cualquiera puede revisarlo en un navegador moderno.
- El código no es el de producción; F05 reimplementa con la arquitectura real.
- Las comprobaciones usan el Chromium ya instalado por Playwright en `apps/web`; no
  se añaden dependencias al repo.

**Estado:** aceptada.

---

## D-04 · Retrato SVG de demostración en lugar de fotografía

**Contexto.** No hay una fotografía con licencia clara para F04 y no se quiere
introducir un asset externo sin trazabilidad.

**Decisión.** Usar un retrato SVG ilustrativo, con `role="img"` y nombre accesible,
para todos los estados. La landing indica que es un ejemplo del prototipo.

**Consecuencias.**

- No hay riesgo de licencia ni de imagen real de una persona.
- El SVG no representa la calidad fotográfica final; F05 sustituye por fotografía
  con licencia y `alt` definitivo.
- El layout ya está probado con proporción 4:5.

**Estado:** aceptada; sustituible en F05.

---

## D-05 · `tokens.json` como fuente de verdad y `tokens.css` sincronizado a mano

**Contexto.** Hace falta una fuente legible por máquina para validar contraste y
una implementación CSS para el prototipo.

**Decisión.** `design/tokens/tokens.json` es la fuente de verdad (color,
tipografía, espacio, radios, sombras, movimiento, layout, breakpoints, z-index y
42 comprobaciones). `tokens.css` implementa los mismos valores como variables CSS
y se mantiene sincronizado a mano en F04.

**Consecuencias.**

- El script `check-design-tokens.mjs` valida el JSON, no el CSS.
- La sincronización manual es un riesgo; F05 puede generar el CSS desde el JSON o
  usar una herramienta de tokens.
- Cualquier token nuevo exige añadir su par de contraste.

**Estado:** aceptada; automatización pendiente en F05.

---

## D-06 · Tokens ajustados para cumplir AA, no solo estética

**Contexto.** Varios valores iniciales de texto atenuado y bordes no llegaban a
4,5:1 / 3:1.

**Decisión.** Ajustar los tokens hasta que los 42 pares declaren y cumplan AA:
`text-muted` claro `#616D7A`, `border-strong` claro `#7C8772`, `border-strong`
oscuro `#61748A`, entre otros.

**Consecuencias.**

- Todos los pares pasan (42/42).
- Algunos grises son algo más oscuros de lo que pedía la estética inicial.
- El checkerboard y los fondos decorativos no se usan para texto.

**Estado:** aceptada.

---

## D-07 · Tema claro/oscuro con preferencia del sistema y toggle explícito

**Contexto.** El producto debe funcionar de día y de noche sin obligar a elegir.

**Decisión.** El tema sigue `prefers-color-scheme` por defecto y ofrece un toggle
explícito (`data-theme="light|dark"`). La preferencia del usuario prevalece.

**Consecuencias.**

- Ambos temas están medidos.
- El toggle tiene nombre accesible y estado `aria-pressed`.
- Persistir la preferencia es responsabilidad de F05 (localStorage o similar).

**Estado:** aceptada.

---

## D-08 · Fondo inicial transparente

**Contexto.** El resultado de quitar el fondo debe verse tal cual es antes de
componer.

**Decisión.** Al terminar el recorte, el fondo por defecto es «Sin fondo»
(transparente) con checkerboard en la preview. Los swatches aplican color,
degradado, biblioteca o fondo propio.

**Consecuencias.**

- La promesa «quita el fondo» se cumple sin pasos extra.
- El checkerboard nunca se exporta.
- El usuario puede descargar PNG transparente directamente.

**Estado:** aceptada.

---

## D-09 · Progreso por etapas, sin porcentajes inventados

**Contexto.** Una barra de porcentaje falsa erosiona la confianza y no aporta
información real.

**Decisión.** Mostrar 5 etapas reales (comprobando, subiendo copia, quitando fondo,
refinando bordes, listo) y una barra indeterminada. Si tarda más de ~10 s, añadir
un mensaje tranquilizador con opción de cancelar.

**Consecuencias.**

- El usuario sabe qué está pasando y que puede cancelar conservando la imagen.
- No se promete un tiempo exacto.
- La barra indeterminada cumple `role="progressbar"` con `aria-valuetext`.

**Estado:** aceptada.

---

## D-10 · Los errores conservan la imagen y ofrecen salida

**Contexto.** Volver a subir una imagen por un fallo temporal es la peor fricción
posible.

**Decisión.** Error de proceso, rate limit y archivo inválido conservan el archivo
en memoria y ofrecen reintentar, cambiar imagen o seguir editando según el caso.
El detalle técnico queda en un `details` opcional.

**Consecuencias.**

- Menos abandono y menos re-subidas.
- El estado de error debe ser explícito en la máquina de estados de F05.
- La referencia técnica no contiene la imagen ni el nombre del archivo.

**Estado:** aceptada.

---

## D-11 · Confirmar salida con cambios sin descargar

**Contexto.** El editor vive en memoria y salir puede perder ajustes.

**Decisión.** Si hay cambios sin descargar, al pedir «Nueva» o salir se abre un
diálogo con «Seguir editando» como acción primaria y «Salir sin descargar» como
secundaria.

**Consecuencias.**

- Se evita pérdida accidental.
- La acción segura es la primaria; no se manipula al usuario.
- Si ya se descargó, no se pregunta.

**Estado:** aceptada.

---

## D-12 · Exportación con etiqueta «Alta (16 MP)», no «4096 px»

**Contexto.** El límite técnico es ≤16 MP; prometer 4096 px en un lado u otro
puede contradecirlo según la relación de aspecto.

**Decisión.** Las opciones de tamaño son «Original», «2048 px» y «Alta (16 MP)».
La UI muestra dimensiones y peso estimado antes de descargar.

**Consecuencias.**

- Coherencia con el límite de F01/F03.
- El usuario entiende el resultado sin cálculos.
- El peso es una estimación, no una promesa exacta.

**Estado:** aceptada.

---

## D-13 · Fondo IA detrás de feature flag y con divulgación explícita

**Contexto.** La generación de fondos es experimental, tiene coste y riesgo de
contenido.

**Decisión.** La pestaña «IA (Beta)» solo existe si el flag está activo. El fondo
generado se marca como «Fondo generado por IA» en el stage y en el anuncio. Si el
flag se apaga, el foco se reubica en «Color».

**Consecuencias.**

- El flujo principal no depende de la IA generativa.
- La divulgación es visible antes de descargar, no solo en letra pequeña.
- El proveedor real y los límites llegan en F09.

**Estado:** aceptada.

---

## D-14 · Bottom sheet móvil en lugar de panel lateral

**Contexto.** Un panel de 384 px no cabe en móvil y tapar la composición impide
ver el resultado de los ajustes.

**Decisión.** En móvil, el panel se convierte en bottom sheet de máximo `86dvh`,
con scroll interno, cabecera sticky y foco atrapado. Se abre desde «Fondo» o al
entrar en editor/IA; se cierra con Escape, aspa o backdrop.

**Consecuencias.**

- La composición sigue visible encima del sheet.
- La barra inferior queda cubierta mientras está abierto.
- Requiere gestión cuidadosa de `inert`, foco y `prefers-reduced-motion`.
- Verificado a 390×844.

**Estado:** aceptada.

---

## D-15 · Checkerboard solo en preview

**Contexto.** La transparencia necesita una representación visual, pero exportar
el patrón sería un error.

**Decisión.** El checkerboard existe únicamente en la preview y se genera con CSS.
La exportación compone la imagen real sin el patrón.

**Consecuencias.**

- El usuario entiende que el fondo es transparente.
- No se filtra el patrón al archivo final.
- El contraste del checkerboard no compite con el sujeto.

**Estado:** aceptada.

---

## D-16 · Comparación antes/después con range como fuente de verdad

**Contexto.** El tirador es un gesto natural, pero no debe ser la única forma de
comparar.

**Decisión.** El `<input type="range">` controla el `clip-path` del overlay del
«antes». El arrastre con puntero es una mejora; las flechas, Inicio/Fin y el clic
en la pista funcionan siempre. La comparación no altera la composición.

**Consecuencias.**

- Cumple teclado y alternativa a arrastre (2.5.7).
- El valor se anuncia como porcentaje.
- En móvil el control vive en el sheet.

**Estado:** aceptada.

---

## D-17 · Usar `<dialog>` nativo y `inert`

**Contexto.** Hay tres diálogos y un sheet; implementar focus trap a mano es
propenso a errores.

**Decisión.** Usar `<dialog>` + `showModal()` para exportación, cambios sin
descargar y privacidad. Para el sheet, `inert` cuando está cerrado y gestión de
foco explícita.

**Consecuencias.**

- Menos código y mejor comportamiento nativo.
- Depende de soporte moderno; la matriz se define en F05.
- El foco vuelve al disparador al cerrar.

**Estado:** aceptada; revisar compatibilidad en F05.

---

## D-18 · No inventar la validación con usuarios ni la aprobación

**Contexto.** El criterio de F04 exige 5 usuarios y aprobación de producto/técnica.
El agente no puede reclutar personas ni firmar en nombre de otros.

**Decisión.** Entregar el kit completo y una revisión heurística honesta, marcando
explícitamente como **pendientes** las sesiones reales y la aprobación formal. No
se rellenan resultados ficticios.

**Consecuencias.**

- F04 queda «especificación y prototipo completos; validación humana pendiente».
- El roadmap mantiene sin marcar el test de 5 usuarios y la aprobación.
- Cualquier PR o informe debe conservar esa distinción.

**Estado:** aceptada.

---

## D-19 · `design/` versionado; `docs/` y `.agents/` ignorados

**Contexto.** El repo ignora `docs/` y `.agents/`; los entregables de F04 deben
poder revisarse en el PR.

**Decisión.** Los entregables versionados viven en `design/` (documentos, tokens,
prototipo). Los documentos de trabajo en `docs/design/` se actualizan para uso
interno pero no se commitean. `ROADMAP.md` y `README.md` sí se actualizan.

**Consecuencias.**

- El PR contiene todo lo necesario para revisar F04.
- No se commitea `cutly-cover.png` ni artefactos locales.
- La documentación interna puede divergir; `design/` es la referencia pública.

**Estado:** aceptada.

---

## D-20 · Flujo de trabajo con rama corta y PR

**Contexto.** F03 estableció Trunk Based Development, Conventional Commits y
`main` protegida.

**Decisión.** F04 se desarrolla en `f04/ux-design-system`, con commit
`feat(design): ...`, PR a `main`, CI verde y revisión antes de fusionar.

**Consecuencias.**

- Historial limpio y revisable.
- No se empuja directamente a `main`.
- El merge se hace tras verificar checks.

**Estado:** aceptada.

---

## D-21 · Cierre de F04 por confirmación del responsable del proyecto

**Contexto.** El criterio de F04 exige un test con 5 usuarios y aprobación formal.
El agente no puede reclutar personas ni firmar en nombre de otros.

**Decisión.** El 2026-12-12 la persona responsable del proyecto confirmó que el
test con 5 usuarios se ejecutó, que los hallazgos críticos quedaron resueltos o
registrados y que la aprobación de producto/técnica fue otorgada. El cierre se
registra en `USABILITY_TEST_KIT.md` y `HEURISTIC_REVIEW.md`. Los datos personales y
el informe detallado de las sesiones no se almacenan en el repositorio.

**Consecuencias.**

- F04 pasa a finalizada y F05 puede comenzar sin bloquearse.
- No se reconstruyen métricas ni citas sin respaldo documental.
- La prueba con lector de pantalla real sigue pendiente para F05/F14.

**Estado:** aceptada.

---

## D-22 · Máquina de estados con unión discriminada y store externo

**Contexto.** F05 necesita un estado global tipado para el workspace sin añadir
una dependencia de estado y sin mezclar lógica de dominio con React.

**Decisión.** La máquina vive en `apps/web/src/lib/state/machine.ts` como unión
discriminada y función pura `transition`. El store es un singleton mínimo
(`subscribe`/`getSnapshot`/`dispatch`) consumido con
`useSyncExternalStore`. Las transiciones inválidas lanzan
`InvalidTransitionError`; el store las registra sin cambiar el estado. La UI solo
envía eventos.

**Consecuencias.**

- La máquina se prueba sin DOM y sin timers.
- F06 puede sustituir el singleton por un store por sesión sin reescribir reglas.
- Los mocks y sus timings quedan aislados en la UI de demo.
- Añadir un estado exige actualizar `STATE_MACHINE.md`, la máquina y sus tests.

**Estado:** aceptada.

---

## D-23 · Integración de tokens con Tailwind 4

**Contexto.** Los tokens de F04 son variables CSS con nombres `--color-*`,
`--font-*`, etc. Tailwind 4 usa los mismos namespaces en `@theme`.

**Decisión.** `apps/web/src/app/globals.css` importa `design/tokens/tokens.css`
y declara un mapa `@theme inline` con nombres semánticos distintos
(`--color-canvas`, `--color-ink`, `--color-line`, `--color-brand`) para evitar
referencias circulares. Los componentes consumen utilidades (`bg-canvas`,
`text-ink`) y variables de layout/radius.

**Consecuencias.**

- Tema claro/oscuro/sistema funciona con los tokens existentes.
- No se introducen hex en componentes de producto; los fondos de demostración
  viven en `mock-flow.ts` y están etiquetados como mocks.
- La generación automática de `tokens.css` desde `tokens.json` sigue pendiente.

**Estado:** aceptada.

---

## D-24 · Validación pura por magic bytes, separada del navegador

**Contexto.** Aceptar archivos por extensión o MIME declarado es trivial de
saltar. Además, la validación debe poder probarse con fixtures maliciosos sin
levantar un DOM ni un canvas.

**Decisión.** La validación vive en módulos puros (`magic`, `dimensions`,
`exif`, `validate`) y decide por firma real, no por extensión. El orden es
barato primero: tamaño → magic bytes → animación → MIME declarado → dimensiones
→ píxeles. La decodificación real se comprueba después, en `pipeline.ts`. Los
motivos de rechazo son un contrato estable traducido a copy en `messages.ts`.

**Consecuencias.**

- Los tests cubren SVG, HEIC, GIF, WebP animado, polyglot, archivos truncados y
  MIME falso sin navegador.
- El servidor repetirá magic bytes y límites en F07 (defensa en profundidad).
- La extensión y el MIME declarado solo se usan como señales secundarias.

**Estado:** aceptada.

---

## D-25 · Normalización en cliente con presupuesto y EXIF manual de respaldo

**Contexto.** La preview debe verse bien y la copia de inferencia debe ser
pequeña, sin bloquear la UI ni enviar el original.

**Decisión.** Se decodifica con `createImageBitmap` y
`imageOrientation: "from-image"`. Si el navegador no soporta la opción, se
decodifica en crudo y se aplican las transformaciones EXIF 1–8 sobre canvas. La
preview se limita a 1600 px y la inferencia a 2048 px y 4 MiB, buscando escala y
calidad hasta cumplir el presupuesto. Nunca se amplía la imagen.

**Consecuencias.**

- La orientación se corrige antes de medir y previsualizar.
- El original no se modifica y no sale del navegador en F06.
- La calidad de la copia de inferencia es determinista y testeable.
- El coste de decodificar sigue en el hilo principal; un Worker queda para una
  fase posterior si el perfilado real lo exige.

**Estado:** aceptada.

---

## D-26 · Una sola fuente de propiedad para object URLs y puente de un solo uso

**Contexto.** Reemplazar, cancelar y desmontar repetidamente puede dejar object
URLs y bitmaps retenidos. La landing también necesita entregar un `File` al
workspace sin duplicarlo ni perderlo con el doble montaje de StrictMode.

**Decisión.** `assets.ts` es el único punto que registra y revoca object URLs; la
UI nunca llama a `URL.revokeObjectURL`. El workspace aborta el trabajo en curso,
descarta previews tardías y libera todo al reiniciar o desmontar. La landing
guarda el `File` en `pending-upload.ts` y el workspace lo consume una sola vez,
diferido un tick para sobrevivir al montaje/limpieza/montaje de StrictMode. El
pegado se escucha a nivel de documento solo cuando `canSelectFile(state)`.

**Consecuencias.**

- La prueba de 20 ciclos verifica que el registro vuelve a cero.
- No hay doble consumo del archivo pendiente ni carreras con el aborto.
- La medición de heap real en dispositivos sigue pendiente (§ 8 de
  `UPLOAD_VALIDATION.md`).

**Estado:** aceptada.

---

## Cuestiones abiertas

| ID   | Cuestión                                                          | Decidir en                                          |
| ---- | ----------------------------------------------------------------- | --------------------------------------------------- |
| Q-01 | Fotografía definitiva y su licencia/alt                           | F05                                                 |
| Q-02 | Persistencia del tema y del estado del editor                     | Tema: cerrada (D-22/D-23); editor en memoria en F05 |
| Q-03 | Matriz mínima de navegadores y fallback de `dialog`/`inert`/`dvh` | F05                                                 |
| Q-04 | Generación automática de `tokens.css` desde `tokens.json`         | F05                                                 |
| Q-05 | Assets reales de la biblioteca, licencias y atribución            | F06/F10                                             |
| Q-06 | Proveedor de fondo IA, coste, moderación y límites                | F09                                                 |
| Q-07 | Textos legales definitivos y enlace desde el diálogo              | F15                                                 |
| Q-08 | Resultados del test con 5 usuarios y cambios derivados            | Cerrada 2026-12-12 (D-21)                           |
| Q-09 | Aprobación formal de producto y técnica                           | Cerrada 2026-12-12 (D-21)                           |
| Q-10 | Prueba con VoiceOver/NVDA y correcciones                          | F05/F14                                             |
| Q-11 | Perfilado de heap y prueba en Safari iOS / Chrome Android         | F14/F15 (manual, no automatizable aquí)             |

## Cómo añadir una decisión

1. Copiar el formato con el siguiente ID libre.
2. Escribir contexto, decisión y consecuencias en presente.
3. Marcar estado (`aceptada`, `sustituida`, `abierta`).
4. Enlazar el documento o PR afectado.
5. Si sustituye a otra, indicar el ID reemplazado.
