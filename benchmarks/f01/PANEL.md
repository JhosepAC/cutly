# F01 — Guía del panel ciego

Procedimiento para ejecutar la revisión humana de calidad que falta para cerrar
F01. El panel mide **preferencia percibida** (1–5), no precisión contra máscara:
las métricas objetivas (IoU, F1 de borde, MAE) ya están en `REPORT.md`.

## Qué se evalúa

11 imágenes cualitativas (mascotas, producto, cristal, logos, bajo contraste) con
tres recortes cada una: `isnet-general-use`, `u2net` y `birefnet-general-lite`.
Los nombres están ocultos y el orden de los recortes es aleatorio por sesión, así
que la comparación es a ciegas.

Criterios sugeridos para puntuar (1 = inaceptable, 5 = listo para producción):

- bordes en pelo, pelaje y detalles finos;
- transparencias y cristal (¿se conserva lo translúcido?);
- logos y texto (¿letras completas, sin mordiscos?);
- bajo contraste (objeto y fondo de tono parecido);
- artefactos: halos, bordes duros, zonas del fondo que sobreviven.

## Requisitos

- **≥2 evaluadores** distintos, idealmente con perfiles diferentes (diseño,
  foto/producto, alguien sin contexto técnico).
- Cada evaluador puntúa **las 11 imágenes × 3 recortes** (33 puntuaciones).
- Nadie ve los nombres de los modelos hasta terminar.

## 1. Generar la página (si no existe)

Requiere los recortes ya calculados en `out/qualitative`:

```powershell
python benchmarks\f01\report.py `
  --manifest benchmarks\f01\data\qualitative\manifest.json `
  --results benchmarks\f01\out\qualitative `
  --out benchmarks\f01\out\qualitative\review
```

Genera `review/review.html` más las hojas de contacto (`sheet-*.jpg`).

## 2. Servirla en local

`localStorage` y la descarga del JSON funcionan de forma más fiable por HTTP que
abriendo el archivo con `file://`:

```powershell
python -m http.server 8765 --bind 127.0.0.1 `
  --directory benchmarks\f01\out\qualitative\review
```

Abrir `http://127.0.0.1:8765/review.html`. Nada sale de la máquina: no hay
peticiones externas ni telemetría.

## 3. Puntuar

1. Escribir el nombre o alias en **Evaluador** (es obligatorio para agregar).
2. Recorrer las 11 filas y puntuar cada recorte de 1 a 5. El contador superior
   indica el progreso (`n / 11 imágenes puntuadas`).
3. Opcional: **Mostrar u ocultar modelos** revela los nombres y un resumen con la
   media por modelo. Hacerlo **después** de puntuar; si se revela antes, la
   comparación deja de ser ciega y la sesión no sirve como evidencia.
4. **Exportar JSON** descarga `f01-ratings-<evaluador>.json`.

Las puntuaciones se guardan en el navegador: se puede cerrar y continuar más
tarde en el mismo equipo y navegador. **Borrar** elimina todo lo guardado.

## 4. Agregar y comprobar el gate

```powershell
python benchmarks\f01\collect_ratings.py `
  --ratings C:\ruta\f01-ratings-ana.json C:\ruta\f01-ratings-beto.json `
  --out benchmarks\f01\results\human-gate.json
```

El script imprime media, mediana y victorias por imagen, y aplica el gate:

| Condición | Umbral |
|---|---|
| Evaluadores distintos | ≥ 2 |
| Cobertura | cada evaluador puntúa todas las imágenes |
| Media de `isnet-general-use` | ≥ 3,5 / 5 |
| Datos | sin valores inválidos ni evaluadores repetidos |

Sale `PASA` solo si se cumplen todas. Con `--out` deja el agregado en
`results/human-gate.json` para adjuntarlo como evidencia.

## 5. Interpretación

- **Pasa:** F01 puede cerrarse en lo humano. Si además la VM real cumple
  latencia/memoria, la fase se marca Finalizada.
- **No pasa por media < 3,5:** no se maquilla el resultado. Opciones: aplicar
  refinado de borde (F09) antes de cerrar, o promover `birefnet-general-lite`
  como modo calidad en hardware ≥16 GB (ADR-0008).
- **No pasa por cobertura o evaluadores:** es un problema de ejecución, no de
  calidad; repetir la sesión.

## Notas

- Los JSON exportados **no** se versionan con datos personales: el campo
  `evaluator` es un alias. El agregado (`human-gate.json`) sí es evidencia
  versionable.
- Si un evaluador repite nombre, el script falla a propósito: cada persona debe
  usar un alias distinto.
- El orden de los recortes se aleatoriza en cada carga, así que dos evaluadores
  ven disposiciones distintas y no se copian posiciones.
