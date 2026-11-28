# F01 — Informe de benchmark de eliminación de fondos

> **Estado:** cierre técnico; pendiente revisión humana ciega  
> **Fecha:** 2026-11-26  
> **Fase:** F01 (spike aislado, sin código de producto)  
> **Evidencia cruda:** `results/summary.json`, `results/summary.csv`, `out/` (local, no versionado)  
> **Scripts:** `prepare_dataset.py`, `benchmark.py`, `metrics.py`, `report.py`, `summarize.py`, `large_source.py`, `collect_ratings.py`, `run_all.ps1`  
> **Panel humano:** procedimiento paso a paso en [`PANEL.md`](PANEL.md)

---

## 1. Resumen ejecutivo

Se evaluaron cuatro modelos locales de `rembg` + ONNX Runtime sobre retratos con
alpha matte (P3M-10K) y un set cualitativo no-retrato. La conclusión es:

- **Baseline MVP:** `isnet-general-use`. Cumple latencia (p95 1,68 s en 2 vCPU),
  memoria (1,68 GB), licencia Apache-2.0 y tasa de fallo 0 %. Es el mejor
  equilibrio calidad/recursos dentro de 2 vCPU/4 GB.
- **Fallback de carga:** `u2net`. p95 0,70 s y 1,02 GB; algo peor en bordes
  (boundary F1 0,555 vs 0,589), útil si la concurrencia aprieta.
- **Modo calidad:** `birefnet-general-lite`. Calidad muy superior (boundary F1
  0,800; MAE 0,0045) y latencia aceptable en 2 vCPU (11,2 s), pero **12 GB de
  RSS**: no cabe en 4 GB. Solo viable en una instancia de ≥16 GB o GPU, detrás
  de un flag.
- **Descartados para el MVP:** `birefnet-general` (≈100 s en CPU, 10,8 GB) y
  `bria-rmbg`/RMBG-2.0 (licencia **CC BY-NC 4.0**, no comercial).
- **APIs gestionadas:** siguen como fallback opcional, apagadas por defecto y
  solo con consentimiento/DPA. F01 no las necesita para el camino principal.

**Gate de calidad:** el baseline no cumple “boundary F1 dentro del 5 % del
mejor” si el “mejor” es BiRefNet (0,589 vs 0,807, −27 %). Sí es el mejor modelo
viable en 4 GB y está a 3,4 puntos absolutos de `u2net`. El gate queda
**condicionado**: aceptar la brecha documentada y mitigarla en F09 (refinado de
bordes + golden set), o habilitar BiRefNet-lite en una instancia mayor como modo
calidad. La preferencia humana ciega **no se ha ejecutado**; es el único
criterio pendiente para cerrar F01.

---

## 2. Metodología

### 2.1 Datos

| Set | Fuente | Licencia | Uso |
|---|---|---|---|
| Cuantitativo | P3M-10K, split `P3M_500_P` (60 retratos con alpha matte) | MIT; caras difuminadas | IoU, boundary F1, MAE, latencia, memoria |
| Cualitativo | 11 imágenes de Wikimedia Commons (mascotas, productos, cristal, logos, niebla, multitud, paisaje) | CC0/PD/CC BY/CC BY-SA | Inspección visual y modos de fallo |

P3M-10K se muestrea de forma determinista (paso uniforme sobre las 500 filas) y
se guardan hashes SHA-256 de imagen y máscara en `results/p3m-manifest.json`. Las
imágenes **no se versionan**: son datos de evaluación y no deben redistribuirse
desde el repositorio. El set cualitativo conserva título, autor, licencia y URL
en `results/qualitative-manifest.json`.

Limitación: P3M son retratos; el set cualitativo cubre el resto de categorías
pero **sin ground truth**, así que no produce métricas objetivas.

### 2.2 Hardware y configuración

| Elemento | Valor |
|---|---|
| CPU | Intel Core i7-12700KF, 12 núcleos / 20 hilos lógicos |
| RAM | 31,8 GB |
| SO | Windows 11 Pro 10.0.26300 |
| Python | 3.12.2 |
| rembg | 2.0.88 |
| ONNX Runtime | 1.32.0 (CPU) |
| Entrada | lado mayor forzado a **2048 px** (NFR) |
| Preproceso | resize Lanczos; sin post-proceso de máscara (`post_process_mask=False`) |
| Repeticiones | 1 por imagen + 1 warmup por proceso |
| Aislamiento | un proceso por modelo; RSS muestreado cada 50 ms |

**Emulación de 2 vCPU:** afinidad a dos CPU lógicas (`0,2`, núcleos físicos
distintos) **y** `OMP_NUM_THREADS=2` (ONNX intra/inter-op = 2). Es un proxy, no
una VM cloud real; se documenta como tal. También se midió afinidad sola (20
hilos por defecto) como cota conservadora.

### 2.3 Modelos y artefactos

| Modelo | Archivo | SHA-256 (prefijo) | Licencia |
|---|---|---|---|
| `u2net` | `u2net.onnx` (176 MB) | `8d10d2f3…` | Apache-2.0 |
| `isnet-general-use` | `isnet-general-use.onnx` (179 MB) | `60920e99…` | Apache-2.0 |
| `birefnet-general-lite` | `birefnet-general-lite.onnx` (224 MB) | `56000243…` | MIT |
| `birefnet-general` | `birefnet-general.onnx` (973 MB) | `58f621f0…` | MIT |
| `bria-rmbg` | RMBG-2.0 | — | **CC BY-NC 4.0** (no evaluado) |

---

## 3. Resultados cuantitativos

### 3.1 Calidad (P3M-10K)

| Modelo | n | IoU ↑ | Boundary F1 ↑ | MAE ↓ | Cobertura Δ |
|---|---:|---:|---:|---:|---:|
| `u2net` | 60 | 0,897 | 0,555 | 0,0587 | −4,6 % |
| `isnet-general-use` | 60 | 0,892 | 0,589 | 0,0500 | −2,4 % |
| `birefnet-general-lite` | 20 | **0,990** | **0,800** | **0,0045** | +0,15 % |
| `birefnet-general` | 12 | **0,990** | **0,807** | 0,0048 | +0,11 % |

Lectura:

- BiRefNet es otra liga en alpha suave, pelo y bordes: MAE 10–13× menor.
- `isnet` supera a `u2net` en boundary F1 (+6,1 % relativo) y MAE (−15 %), con
  IoU casi idéntico. Es el mejor modelo que cabe en 4 GB.
- La cobertura negativa de `u2net`/`isnet` indica una ligera tendencia a
  recortar de más (especialmente pelo suelto).

Boundary F1 se calcula con bordes de 1 px y tolerancia de 2 px, tras redimensionar
la máscara predicha a la resolución del ground truth. El detalle está en
`metrics.py`.

### 3.2 Latencia y memoria

| Configuración | Modelo | n | p50 (s) | p95 (s) | RSS pico | Fallos |
|---|---|---:|---:|---:|---:|---:|
| Nativa (20 hilos) | `u2net` | 60 | 1,74 | 1,95 | 1,03 GB | 0 % |
| Nativa (20 hilos) | `isnet-general-use` | 60 | 3,20 | 3,52 | 1,65 GB | 0 % |
| Nativa (20 hilos) | `birefnet-general-lite` | 20 | 23,01 | 51,26¹ | 12,04 GB | 0 % |
| Nativa (20 hilos) | `birefnet-general` | 12 | 98,38 | 103,15¹ | 10,85 GB | 0 % |
| **2 vCPU (2 hilos)** | **`u2net`** | 15 | **0,66** | **0,70** | **1,02 GB** | **0 %** |
| **2 vCPU (2 hilos)** | **`isnet-general-use`** | 15 | **1,64** | **1,68** | **1,68 GB** | **0 %** |
| **2 vCPU (2 hilos)** | **`birefnet-general-lite`** | 4 | **10,63** | **11,23** | **12,05 GB** | **0 %** |
| 2 vCPU (solo afinidad) | `isnet-general-use` | 30 | 3,83 | 4,13 | 1,70 GB | 0 % |
| 2 vCPU (solo afinidad) | `u2net` | 30 | 2,37 | 2,75 | 1,02 GB | 0 % |
| 2 hilos SMT (0,1) | `isnet-general-use` | 20 | 4,97 | 5,24 | 1,68 GB | 0 % |
| 2 hilos SMT (0,1) | `u2net` | 20 | 2,84 | 3,02 | 1,02 GB | 0 % |

¹ Las ejecuciones nativas de BiRefNet se solaparon con una ejecución manual y
están infladas por contención. La medición aislada de 2 vCPU (11,23 s para lite)
es la referencia de latencia. Aun con la cota conservadora, `birefnet-general`
queda muy por encima de 15 s.

Hallazgos:

- Limitar los hilos de ONNX a 2 **mejora** la latencia frente a dejar 20 hilos
  compitiendo por 2 CPU (isnet 4,13 s → 1,68 s). El despliegue en 2 vCPU debe
  fijar `OMP_NUM_THREADS=2`.
- El coste de pre/post-proceso escala con la resolución de entrada: a 1280 px,
  `u2net` tarda ~0,26 s e `isnet` ~0,71 s; a 2048 px, 0,70 s y 1,68 s.
- BiRefNet-lite **sí cumple latencia** en 2 vCPU (11,2 s), pero **no memoria**
  (12 GB). La memoria es el bloqueo real, no el tiempo.
- `birefnet-general` no es viable en CPU: ~100 s y 10,8 GB.

### 3.3 Fuente grande (20 MP)

Prueba adicional con una imagen sintética de 5472×3648 (≈20 MP) para medir el
pipeline completo: decodificar JPEG, redimensionar a 2048 y inferir. La imagen es
sintética, sin ground truth; solo mide latencia y memoria, no calidad.

| Modelo | Original → inferencia | Decode+resize p50 | Inferencia p50 | Total p50 | Total p95 | RSS pico |
|---|---|---:|---:|---:|---:|---:|
| `u2net` | 5472×3648 → 2048×1365 | 0,67 s | 0,61 s | **1,28 s** | **1,29 s** | 1,11 GB |
| `isnet-general-use` | 5472×3648 → 2048×1365 | 0,83 s | 1,50 s | **2,33 s** | **2,35 s** | 1,68 GB |

El decodificado/redimensionado añade ~0,7–0,8 s, pero el total sigue muy por
debajo del p95 de 15 s y de 3,5 GB. No incluye subida por red, codificación PNG de
salida ni composición en el navegador. Evidencia: `results/large-source-*.json` y
`summary.json` → `large_source`.

---

## 4. Resultados cualitativos

Set de 11 imágenes (Wikimedia Commons; 1280 px). La hoja comparativa está en
`out/qualitative/review/sheet-all.jpg` y la página ciega en
`out/qualitative/review/review.html` (locales, no versionadas).

| Caso | Observación | Implicación |
|---|---|---|
| Gato, conejo | Los tres modelos recortan bien; BiRefNet conserva mejor el pelaje fino. `u2net` deja algún halo. | Caso favorable para todos. |
| Zapatillas, auriculares, botella, flor | `isnet`/`u2net` muy cerca de BiRefNet; bordes limpios. | El baseline es suficiente para producto. |
| Letrero de neón | Todos fallan parcialmente: BiRefNet pierde la parte inferior; `isnet`/`u2net` capturan más pero con artefactos. | Añadir aviso de “sujeto ambiguo” y permitir reintento. |
| Niebla / bajo contraste | Todos fallan: recortan personas y árboles como fondo. | Caso no soportado; detectar baja confianza y guiar al usuario. |
| Bandada de pájaros | Máscaras ruidosas; `u2net` incluye textura de fondo. | No prometer segmentación de multitudes. |
| Montaña / skyline | El “sujeto” es la escena completa; los modelos aplican sesgo de saliencia y recortan casi todo. | El producto debe exigir un sujeto claro; no es un fallo del modelo. |

Conclusión cualitativa: los modelos locales son fiables con **un sujeto claro**
(mascotas, producto, botella, flor) y fallan en escenas ambiguas o de bajo
contraste. La UI debe comunicar esa expectativa y ofrecer reintento, no prometer
segmentación universal.

---

## 5. Matriz de licencias

| Artefacto | Código | Pesos | Uso comercial | Evidencia |
|---|---|---|---|---|
| `rembg` | MIT | — | Sí | GitHub license API |
| U-2-Net (`u2net`) | Apache-2.0 | Apache-2.0 (repo original) | Sí | GitHub license API |
| IS-Net / DIS (`isnet-general-use`) | Apache-2.0 | Apache-2.0 (repo original) | Sí | GitHub license API |
| BiRefNet / lite | MIT | MIT | Sí | GitHub + Hugging Face API |
| RMBG-1.4 | — | BRIA RMBG 1.4 (source-available, non-commercial) | **No** | Hugging Face cardData |
| RMBG-2.0 (`bria-rmbg`) | — | **CC BY-NC 4.0** | **No** | Hugging Face cardData |
| remove.bg / Photoroom / BRIA API | — | Términos comerciales | Sí, con contrato/DPA | Términos del proveedor |
| `@imgly/background-removal` | AGPL-3.0 | Verificar | Copyleft; revisar | Repo del proyecto |

**Gate legal:** `u2net`, `isnet` y BiRefNet permiten uso comercial con aviso de
licencia. RMBG queda **bloqueado** sin acuerdo comercial. Las APIs gestionadas
solo se activan con consentimiento, DPA y presupuesto.

> Esto es una lectura técnica de las licencias, no asesoría legal. La revisión
> formal sigue en F15.

---

## 6. Evaluación de los gates de F01

| Gate | Umbral | Resultado | Estado |
|---|---|---|---|
| Licencia comercial | Clara o acuerdo | u2net/isnet/BiRefNet: sí; RMBG: no | ✅ baseline |
| Latencia p95 (2 vCPU, 2048 px) | ≤15 s | isnet 1,68 s; u2net 0,70 s; BiRefNet-lite 11,23 s | ✅ |
| Memoria pico | ≤3,5 GB | isnet 1,68 GB; u2net 1,02 GB; BiRefNet 12,05 GB | ✅ baseline / ❌ BiRefNet |
| Tasa de fallo | <3 % | 0/60 P3M; 0/11 cualitativo | ✅ |
| Boundary F1 vs mejor | ≤5 % | isnet 0,589 vs BiRefNet 0,807 (−27 %) | ❌ |
| Preferencia humana | ≥3,5/5, 2+ evaluadores | No ejecutada | ⏳ |
| Coste | ≤USD 0,005/imagen a 50k | ≈USD 0,0007/imagen (1 instancia) | ✅ |
| Reproducible | Scripts + pins + hashes | Sí | ✅ |

**Interpretación del gate de calidad.** Si “mejor” significa el mejor modelo
absoluto (BiRefNet), ningún modelo que quepa en 4 GB cumple. Si se restringe a
los modelos viables en 4 GB, `isnet` es el mejor y está a 3,4 puntos absolutos
de `u2net` (6,1 % relativo). La decisión propuesta es aceptar la brecha frente a
BiRefNet y mitigarla, no fingir que se cumple.

---

## 7. Recomendación

1. **Baseline (`AI_MODEL=isnet-general-use`)** en 2 vCPU/4 GB, `OMP_NUM_THREADS=2`,
   modelo horneado en la imagen, warmup al arrancar.
2. **Fallback de carga (`u2net`)** si la concurrencia o el presupuesto de memoria
   lo exigen; misma interfaz de proveedor.
3. **Modo calidad (`birefnet-general-lite`)** solo en instancias ≥16 GB o GPU,
   detrás de flag y con consentimiento de coste. No es el default del MVP.
4. **RMBG bloqueado** hasta acuerdo comercial; no incluir sus pesos en la imagen.
5. **APIs gestionadas** off por defecto; fallback con consentimiento/DPA si F09
   demuestra que la calidad local no alcanza para un segmento.
6. **Mitigación de calidad:** refinado de bordes (guided filter/feather) y golden
   set en F09; medir de nuevo boundary F1 y preferencia humana.
7. **UI:** detectar máscaras vacías/llenas o de baja confianza y pedir una imagen
   con sujeto más claro; no prometer escenas completas.

**Impacto en el roadmap:** F08 puede implementar el proveedor local con `isnet`
sin esperar GPU. F09 asume el refinado de bordes como trabajo real, no opcional.
F14 debe validar concurrencia y memoria con el modelo real. F18/F19 ajustan coste
con la latencia medida.

---

## 8. Limitaciones y trabajo pendiente

- **Preferencia humana ciega:** no ejecutada. La página `review.html` ya recoge
  puntuaciones 1–5, las guarda en el navegador y exporta un JSON por evaluador;
  `collect_ratings.py` calcula medias, victorias y el gate (≥2 evaluadores,
  cobertura completa y media ≥3,5). Falta que la usen personas reales;
  instrucciones en [`PANEL.md`](PANEL.md).
- **2 vCPU es una emulación** (afinidad + 2 hilos), no una VM cloud. Repetir en
  la instancia real de F02/F18.
- **P3M son retratos:** la calidad en producto/cristal/logos es cualitativa, sin
  ground truth. Ampliar el set dorado en F09.
- **Fuente grande sintética:** la prueba de 20 MP mide latencia/memoria, no
  calidad; no sustituye una foto real de 4K/20 MP.
- **BiRefNet y memoria:** 12 GB con la configuración por defecto. Explorar
  cuantización INT8, `enable_cpu_mem_arena=False` o entrada menor antes de
  descartarlo para un modo calidad en CPU.
- **GPU:** no medida; el objetivo p95 ≤5 s con GPU sigue sin evidencia.
- **APIs gestionadas:** no evaluadas por coste/privacidad; quedan como fallback.

---

## 9. Reproducción

```powershell
# 1. Entorno aislado (Python 3.12)
python -m venv .venv-f01
.\.venv-f01\Scripts\python.exe -m pip install -r benchmarks\f01\requirements.txt

# 2. Dataset (P3M-10K, split P3M_500_P)
#    Descargar el parquet y extraer 60 muestras deterministas:
python benchmarks\f01\prepare_dataset.py `
  --parquet C:\ruta\P3M_500_P.parquet `
  --out C:\ruta\p3m --count 60

# 3. Benchmark (secuencial; un proceso por modelo)
.\benchmarks\f01\run_all.ps1 `
  -Python .\.venv-f01\Scripts\python.exe `
  -Data C:\ruta\p3m -Out .\benchmarks\f01\out

# 4. Métricas y resumen
python benchmarks\f01\metrics.py --manifest C:\ruta\p3m\manifest.json `
  --results benchmarks\f01\out\metrics\native --out benchmarks\f01\out\metrics\native
python benchmarks\f01\summarize.py

# 5. Set cualitativo y hojas de contacto
python benchmarks\f01\build_qualitative_set.py --out benchmarks\f01\data\qualitative
python benchmarks\f01\report.py `
  --manifest benchmarks\f01\data\qualitative\manifest.json `
  --results benchmarks\f01\out\qualitative `
  --out benchmarks\f01\out\qualitative\review

# 6. Fuente grande (20 MP): decodificar + redimensionar + inferir
python benchmarks\f01\large_source.py `
  --image C:\ruta\large-20mp.jpg `
  --model isnet-general-use `
  --out benchmarks\f01\results\large-source-isnet-general-use.json `
  --repeats 3 --affinity 0,2 --threads 2

# 7. Panel humano ciego: abrir review.html, puntuar y exportar un JSON por
#    evaluador; luego agregar y comprobar el gate.
python benchmarks\f01\collect_ratings.py `
  --ratings C:\ruta\f01-ratings-ana.json C:\ruta\f01-ratings-beto.json `
  --out benchmarks\f01\results\human-gate.json
```

Los modelos se descargan la primera vez a `~/.rembg/models`. Los hashes quedan
en `out/*/meta.json` y en `results/summary.json`.

---

## 10. Archivos de evidencia

| Archivo | Contenido |
|---|---|
| `results/summary.json` | Agregados por configuración y modelo + cualitativas + fuente grande |
| `results/summary.csv` | Tabla plana para hoja de cálculo |
| `results/large-source-*.json` | Pipeline completo sobre fuente de 20 MP (latencia/RSS) |
| `results/human-gate.json` | Agregado del panel ciego y veredicto del gate (cuando se ejecute) |
| `results/p3m-manifest.json` | 60 entradas con hashes y procedencia (sin imágenes) |
| `results/qualitative-manifest.json` | 11 imágenes con autor, licencia y URL |
| `out/` | Resultados crudos, máscaras y hojas de contacto (ignorado por Git) |

---

## 11. Historial

| Fecha | Cambio |
|---|---|
| 2026-11-26 | Benchmark ejecutado, métricas calculadas, set cualitativo y recomendación. |
| 2026-11-27 | Prueba de fuente grande (20 MP): pipeline completo 2,35 s p95 y 1,68 GB con `isnet`; panel humano ciego con recogida de puntuaciones y `collect_ratings.py`. |
