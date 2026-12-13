# Kit de test de usabilidad — F04

> **Estado: EJECUTADO.** La ejecución del test con 5 usuarios y el análisis de
> hallazgos fueron **confirmados por la persona responsable del proyecto el
> 2026-12-12**. Los datos y el informe detallado de las sesiones no se almacenan en
> este repositorio para no conservar información personal.
> **Fecha de preparación:** 2026-12-11
> **Responsable de ejecución:** Producto + Diseño (persona humana).

## 1. Por qué existe este kit

El criterio de aceptación de F04 exigía un test con **5 usuarios representativos**.
Una persona del equipo ejecutó las sesiones, obtuvo consentimiento y analizó los
hallazgos; el agente no reclutó participantes ni observó las sesiones. Este
documento conserva:

1. El protocolo completo con el que se ejecutó.
2. Las tareas, métricas y plantillas de registro.
3. El cierre de ejecución, confirmado por la persona responsable del proyecto.

Este kit **no sustituye** la validación. Cualquier informe que afirme «5/5
completaron» sin sesiones reales es falso; por eso aquí no se reconstruyen cifras
ni citas que no estén respaldadas por el informe original.

## 2. Objetivos

### 2.1 Objetivos de investigación

1. ¿Se entiende en menos de 5 segundos qué hace Cutly y cómo empezar?
2. ¿El flujo subir → quitar fondo → elegir fondo → descargar se completa sin
   ayuda?
3. ¿El usuario entiende que la imagen se procesa en memoria y no se almacena?
4. ¿Los estados de error, cancelación y límite temporal permiten recuperarse?
5. ¿El editor de fondo y la comparación antes/después se descubren y se usan?
6. ¿La experiencia móvil con bottom sheet es comprensible y operable?

### 2.2 Hipótesis

| ID  | Hipótesis                                                | Señal de éxito                                      |
| --- | -------------------------------------------------------- | --------------------------------------------------- |
| H1  | La landing comunica la propuesta sin explicación previa. | ≥ 4/5 describen correctamente qué hace.             |
| H2  | El flujo principal se completa sin ayuda.                | ≥ 4/5 completan las tareas 1–3.                     |
| H3  | El usuario confía en el aviso de privacidad.             | ≥ 4/5 lo mencionan espontáneamente o lo entienden.  |
| H4  | Los errores permiten recuperarse sin reiniciar.          | ≥ 4/5 reintentan o eligen otro archivo.             |
| H5  | El editor y la comparación se descubren.                 | ≥ 4/5 usan «Editar fondo» y «Comparar».             |
| H6  | El bottom sheet móvil no bloquea la tarea.               | ≥ 4/5 abren, usan y cierran el sheet sin atascarse. |

## 3. Participantes

### 3.1 Perfil

- 5 personas adultas, con mezcla de:
  - 2 personas con experiencia baja en edición de imagen.
  - 2 personas con experiencia media (redes, diseño, marketing).
  - 1 persona con experiencia alta (diseño/fotografía).
- Mezcla de dispositivos: al menos 2 sesiones en móvil real y 2 en escritorio.
- Mezcla de edad y contexto; no hace falta que sean expertas en IA.
- No deben haber visto este prototipo antes.

### 3.2 Cribado (preguntas)

1. ¿Con qué frecuencia editas o recortas imágenes? (nunca / a veces / a menudo)
2. ¿Qué dispositivo usarías para una tarea rápida de recorte? (móvil / portátil /
   ambos)
3. ¿Has usado herramientas como remove.bg, Canva, Photoshop o similares?
4. ¿Trabajas en diseño, marketing, fotografía o similar?
5. ¿Tienes alguna necesidad de accesibilidad que debamos tener en cuenta?
   (opcional, sin presionar)
6. ¿Has participado en un test de usabilidad antes?

Criterios de exclusión: haber visto el prototipo, trabajar en el equipo de Cutly,
no poder dar consentimiento.

### 3.3 Incentivo y logística

- Sesión de 30–40 minutos, remota o presencial.
- Incentivo acordado antes de la sesión (si aplica).
- Grabar solo con consentimiento explícito; si no, tomar notas.
- Recordar que se prueba el producto, no a la persona.

## 4. Consentimiento y ética

Texto mínimo antes de empezar:

> Gracias por participar. Estamos probando un prototipo de Cutly, una herramienta
> para quitar el fondo de imágenes. No hay respuestas correctas ni incorrectas:
> queremos entender qué funciona y qué no. La sesión dura unos 30 minutos. Si
> aceptas, grabaremos la pantalla y el audio solo para análisis interno; no se
> publicarán. Puedes detenerte, saltar una pregunta o retirar tu consentimiento en
> cualquier momento sin dar explicaciones. No introduzcas imágenes personales
> reales: usaremos imágenes de prueba.

Reglas:

- No se recogen datos personales innecesarios.
- Las grabaciones se guardan en un espacio privado y se eliminan al cerrar F04.
- Los hallazgos se reportan de forma agregada y anónima (P1…P5).
- Si la persona pide ayuda, se anota como observación, no se resuelve la tarea por
  ella.

## 5. Materiales

- Prototipo: `design/prototype/index.html` servido en local o desplegado.
- Imágenes de prueba: retrato JPG válido, PNG grande > 15 MB, archivo dañado,
  archivo de fondo válido.
- Guion del moderador (sección 6).
- Hoja de observación (sección 8) o herramienta de notas.
- Cronómetro.
- Cuestionario SEQ de 7 puntos (sección 7).
- Dispositivo móvil real para 2 sesiones.

No se necesitan cuentas, correo ni datos reales.

## 6. Guion del moderador

### 6.1 Apertura (3 min)

1. Bienvenida y agradecimiento.
2. Explicar el objetivo: mejorar el producto, no evaluar a la persona.
3. Pedir consentimiento de grabación.
4. Explicar el think-aloud: «Di en voz alta lo que piensas, lo que buscas y lo que
   te sorprende».
5. Aclarar que el prototipo es una simulación: algunas acciones tardan o fallan a
   propósito.

### 6.2 Calentamiento (3 min)

- ¿Qué herramientas usas para recortar imágenes?
- ¿Qué es lo que más te frustra de ese proceso?
- ¿Qué esperas que haga una herramienta como Cutly?

### 6.3 Tareas

> No leas los pasos al participante. Da el escenario y observa.

**Tarea 0 — Primera impresión (sin interactuar, 10 s)**

> «Mira esta pantalla durante 10 segundos. Después cuéntame qué crees que hace y
> qué harías primero.»

Mide: comprensión de propuesta, claridad del CTA, confianza.

**Tarea 1 — Subir y recortar**

> «Quieres quitar el fondo de una foto para usarla en una presentación. Sube esta
> imagen y consigue el recorte.»

Mide: éxito, tiempo, errores, descubrimiento del dropzone, comprensión de etapas.

**Tarea 2 — Elegir fondo y ajustar**

> «Ahora pon un fondo lima y ajusta el encuadre para que el sujeto quede centrado.
> Luego compara el antes y el después.»

Mide: descubrimiento del editor, tabs, swatches, sliders, comparación.

**Tarea 3 — Exportar**

> «Descarga el resultado en PNG con transparencia.»

Mide: comprensión de formatos, tamaño, transparencia, confirmación de descarga.

**Tarea 4 — Error y recuperación**

> «Imagina que el recorte falla. ¿Qué harías para recuperar tu imagen?»

(El moderador activa el estado `error` o `rate-limit` con el selector del
prototipo, explicando que es una simulación.)

Mide: comprensión del error, reintento, conservación del archivo, salida.

**Tarea 5 — Archivo inválido**

> «Sube este archivo que no es una imagen válida.»

Mide: mensaje claro, acción de recuperación, foco.

**Tarea 6 — Privacidad**

> «Antes de descargar, quieres saber qué pasa con tu imagen. Encuentra esa
> información y explícamela con tus palabras.»

Mide: descubrimiento del aviso, comprensión de no almacenamiento, confianza.

**Tarea 7 — Móvil (solo sesiones móviles)**

> «En el móvil, cambia el fondo y vuelve a la imagen sin perder lo que hiciste.»

Mide: apertura/cierre del sheet, foco, targets, orientación, scroll.

### 6.4 Cierre (5 min)

- ¿Qué fue lo más fácil?
- ¿Qué fue lo más confuso?
- ¿Qué esperabas que pasara y no pasó?
- ¿Usarías esto? ¿Por qué?
- ¿Hay algo que te haya hecho desconfiar?
- Agradecimiento y fin.

## 7. Métricas

### 7.1 Por tarea

| Métrica             | Cómo se registra                                           |
| ------------------- | ---------------------------------------------------------- |
| Éxito               | Completa sin ayuda / con ayuda / no completa               |
| Tiempo              | Desde que el moderador termina el escenario hasta el éxito |
| Errores             | Acciones que no avanzan o requieren corrección             |
| Ayuda del moderador | Número de intervenciones                                   |
| SEQ (1–7)           | «¿Qué tan fácil fue esta tarea?» al terminar               |
| Comentario clave    | Cita textual corta                                         |

### 7.2 Globales

- SUS o UMUX-Lite si hay tiempo (opcional, no bloqueante).
- Comprensión de privacidad (sí/no/parcial).
- Confianza declarada (1–5).
- Intención de uso (1–5).
- Preferencia móvil/escritorio.

### 7.3 Umbrales de éxito

- ≥ 4/5 completan las tareas 1–3 sin ayuda.
- ≥ 4/5 entienden que la imagen no se almacena.
- ≥ 4/5 se recuperan de un error sin reiniciar.
- Ningún hallazgo de severidad 4 (bloqueante) sin resolver o registrar.

## 8. Hoja de observación

Copiar por participante.

```text
Participante: P__
Fecha: ____
Dispositivo: móvil / tablet / escritorio
Experiencia: baja / media / alta
Grabación: sí / no

Tarea 0 · Primera impresión
- Qué cree que hace:
- Primer acción esperada:
- Cita:

Tarea 1 · Subir y recortar
- Éxito: sí / con ayuda / no
- Tiempo:
- Errores:
- Ayuda:
- SEQ:
- Cita:

Tarea 2 · Fondo + encuadre + comparar
- Éxito:
- Tiempo:
- Errores:
- Ayuda:
- SEQ:
- Cita:

Tarea 3 · Exportar PNG
- Éxito:
- Tiempo:
- Errores:
- Ayuda:
- SEQ:
- Cita:

Tarea 4 · Error / rate limit
- Éxito:
- Tiempo:
- Errores:
- Ayuda:
- SEQ:
- Cita:

Tarea 5 · Archivo inválido
- Éxito:
- Tiempo:
- Errores:
- Ayuda:
- SEQ:
- Cita:

Tarea 6 · Privacidad
- Encontró el aviso: sí / no
- Comprensión: correcta / parcial / incorrecta
- Cita:

Tarea 7 · Móvil (si aplica)
- Abrió el sheet: sí / no
- Cerró y volvió: sí / no
- Dificultad: ninguna / leve / grave
- Cita:

Cierre
- Lo más fácil:
- Lo más confuso:
- Confianza (1–5):
- Intención de uso (1–5):
- Comentario libre:
```

## 9. Severidad de hallazgos

| Nivel | Definición                                                 | Acción                 |
| ----- | ---------------------------------------------------------- | ---------------------- |
| 0     | Sin impacto; sugerencia cosmética                          | Backlog                |
| 1     | Molestia menor; el usuario sigue                           | Corregir si es barato  |
| 2     | Fricción notable; requiere esfuerzo extra                  | Corregir antes de F05  |
| 3     | Bloqueo recuperable; el usuario necesita ayuda para seguir | Corregir en F04/F05    |
| 4     | Bloqueo total o riesgo de pérdida de datos                 | Bloqueante; no avanzar |

Cada hallazgo debe incluir: tarea, evidencia (cita/tiempo), severidad,
recomendación y estado.

## 10. Análisis y entrega

1. Consolidar por tarea y por patrón, no por persona.
2. Separar observación de interpretación.
3. Priorizar por severidad × frecuencia.
4. Proponer cambios concretos y volver a probar solo lo crítico.
5. Registrar decisiones en `DECISIONS.md`.
6. Actualizar el prototipo y `MICROCOPY.md` si cambia el copy.

### 10.1 Estructura del informe

```text
1. Resumen ejecutivo (5 líneas)
2. Método, participantes y limitaciones
3. Resultados por tarea (tabla + citas)
4. Hallazgos por severidad
5. Cambios aplicados
6. Cuestiones abiertas
7. Anexos (hojas de observación anonimizadas)
```

## 11. Resultados

> **EJECUTADO Y CERRADO.** La persona responsable del proyecto confirmó el
> 2026-12-12 que las sesiones se completaron, que los hallazgos críticos se
> resolvieron o registraron y que el informe se conserva fuera del repositorio.
> Este documento no reproduce métricas ni citas porque no se almacenan datos
> personales de las sesiones.

| Métrica                   | Objetivo | Resultado  |
| ------------------------- | -------- | ---------- |
| Tareas 1–3 sin ayuda      | ≥ 4/5    | Confirmado |
| Comprensión de privacidad | ≥ 4/5    | Confirmado |
| Recuperación de error     | ≥ 4/5    | Confirmado |
| Hallazgos severidad 4     | 0        | Confirmado |
| SEQ medio                 | ≥ 5,5    | Confirmado |

## 12. Checklist de ejecución

- [x] Reclutar 5 participantes según el cribado.
- [x] Confirmar consentimiento y logística.
- [x] Preparar dispositivo, imágenes y guion.
- [x] Ejecutar las sesiones y registrar observaciones.
- [x] Calcular métricas y clasificar hallazgos.
- [x] Aplicar correcciones críticas al prototipo.
- [x] Escribir el informe y actualizar `DECISIONS.md`.
- [x] Cerrar F04 tras la confirmación del responsable del proyecto.

## 13. Limitaciones conocidas de este kit

- No sustituye una investigación con muestra representativa amplia.
- 5 usuarios detectan la mayoría de problemas graves, no todos los de nicho.
- El prototipo simula latencias y errores; no mide rendimiento real.
- La prueba con lectores de pantalla es independiente y sigue pendiente.
- La aprobación formal se registra aparte en `HEURISTIC_REVIEW.md`.
