# F09 — Informe de refinado de alpha y calidad de bordes

Fecha: 2026-12-16. Versión del refinado: `f09.1`. Generador del set dorado:
`f09.golden.1`.

## Resumen

- Pipeline determinista y versionado en `services/ai/app/alpha_refinement.py`:
  limpieza de ruido/agujeros, erode suave opcional, feather, filtro guiado,
  despill/decontaminación de color y sanity check con fallback a la máscara base.
- Set dorado sintético de 24 casos (pelo, pelaje, cristal, logos y bajo
  contraste) con referencias PNG versionadas, manifiesto, baseline y regresión
  visual con umbral.
- Golden antes/después: boundary F1 `0.888584 → 0.896014`, IoU
  `0.963649 → 0.965762`, S-measure `0.947125 → 0.948776`, MAE
  `0.021118 → 0.020542` y halo/edge color MAE `0.084205 → 0.070329`
  (mejora en los 24 casos). Todas las categorías mejoran de media.
- Máscaras reales locales de F01: 9/11 superan la sanidad; `009` tiene cobertura
  base `0.0013` por debajo de `mask_min_coverage=0.005` (base inválida →
  `INVALID_OUTPUT`); `010` pasa de 431 a 270 componentes (>128) y cae al
  fallback (`refined=False`). Componentes totales `617 → 381`, cobertura
  estable, refinado p50 `434.7 ms` / p95 `650.3 ms` a ~1280 px.
- Perfilado en este entorno CPU: refinado ~1.89 s a 2048 px y ~8.20 s a 4096 px
  (el servicio limita la salida a 2048 px; 4096 queda como referencia F14).
  Sin crecimiento sostenido de RSS en las pasadas medidas.
- `pymatting 1.1.16` llega transitivamente por `rembg[cpu]`; no se añade como
  dependencia directa. A 256 px mejora el halo (`0.0444` vs `0.0703`) pero con
  el trimap reproducible empeora IoU/boundary F1 (`0.9203/0.8301` vs
  `0.9658/0.8960`); al escalar el solver crece de forma superlineal
  (`0.02 s` a 256, `3.47 s` a 2048 solo para alpha). Decisión: posponer el
  matting opcional en el MVP.
- `157 passed, 1 skipped` (smoke real gated por `CUTLY_AI_RUN_MODEL_TESTS=1`,
  verificado también con pesos reales), cobertura `93.72%`, Ruff/mypy limpios.

## Pipeline y parámetros (`DEFAULT_REFINEMENT`, `f09.1`)

| Etapa | Parámetros | Notas |
|---|---|---|
| Limpieza | `min_component_px=1`, `min_component_fraction=0.000005`, `max_hole_px=9`, `max_hole_fraction=0.000002` | Componentes 8-conexas; umbrales escalan con el área (~21 px / ~8 px a 2048). Conservador para preservar hebras finas. |
| Erode | `erode_px=1`, `erode_strength=0.0`, `erode_min_local_support=6` | Implementado y testeado, desactivado por defecto: degradaba cristal/pelo/logos. |
| Feather | `feather_radius=0.2` | Suavizado muy leve del borde. |
| Filtro guiado | `guided_radius=3`, `guided_eps=0.0001`, `guided_strength=0.1`, `guided_preblur=0.0` | Guía por luminancia, mezcla conservadora. |
| Despill | `despill_strength=0.85`, `despill_radius=4.0`, `despill_alpha_floor=0.15`, `despill_core_threshold=0.8`, `despill_background_threshold=0.15` | Unmix con propagación de primer plano y fondo; se omite si no hay núcleo opaco (p. ej. cristal). |
| Sanity | `mask_min_significant_fraction=0.0005`, `mask_max_components=128` + cobertura `0.005..0.99` | Si falla el refinado se devuelve la máscara base (`refined=False`) y se registra `refinement_fallback` con `reason` y `refineVersion`. `INVALID_OUTPUT` solo si la base es inválida. |

Los defaults se ajustaron con el set dorado buscando que ninguna categoría
empeore de media y que el halo baje en los 24 casos. Evitar sobre-procesar:
erosión y matting agresivos pierden detalle fino.

## Set dorado y regresión visual

- 24 casos sintéticos deterministas (`benchmarks/f09/golden_cases.py`):
  5 pelo, 5 pelaje, 5 cristal, 5 logos y 4 bajo contraste.
- Referencias en `benchmarks/f09/golden/` (24 PNG + `baseline.json` +
  `manifest.json`, ~3.9 MB).
- `benchmarks/f09/evaluate_golden.py` re-renderiza cada caso y compara:
  - métricas agregadas con tolerancia `0.01` y no empeorar halo;
  - diferencia de imagen por caso: `mean_abs_diff <= 0.004` y
    `high_diff_fraction <= 0.03`.
- `--update` regenera referencias/baseline; el modo normal pasa con
  `Golden regression OK` y se ejecuta también en pytest.

### Métricas globales (24 casos)

| Métrica | Antes | Después | Delta |
|---|---:|---:|---:|
| Boundary F1 | 0.888584 | 0.896014 | +0.007430 |
| Boundary precision | 0.882805 | 0.900625 | +0.017821 |
| Boundary recall | 0.902399 | 0.899887 | -0.002512 |
| IoU | 0.963649 | 0.965762 | +0.002113 |
| MAE (alpha) | 0.021118 | 0.020542 | -0.000575 |
| S-measure | 0.947125 | 0.948776 | +0.001650 |
| Edge color MAE / halo | 0.084205 | 0.070329 | -0.013876 |

### Por categoría (medias)

| Categoría | Boundary F1 | IoU | S-measure | Halo |
|---|---:|---:|---:|---:|
| Pelo | 0.9259 → 0.9271 | 0.9544 → 0.9565 | 0.9568 → 0.9583 | 0.1013 → 0.0802 |
| Pelaje | 0.8400 → 0.8406 | 0.9552 → 0.9565 | 0.9552 → 0.9562 | 0.0624 → 0.0554 |
| Cristal | 0.8518 → 0.8593 | 0.9706 → 0.9732 | 0.8959 → 0.8966 | 0.1147 → 0.1145 |
| Logos | 0.9274 → 0.9381 | 0.9568 → 0.9602 | 0.9601 → 0.9637 | 0.1051 → 0.0675 |
| Bajo contraste | 0.9002 → 0.9197 | 0.9855 → 0.9867 | 0.9727 → 0.9741 | 0.0258 → 0.0249 |

Casos con caída leve de boundary F1 (todos con mejora clara de halo):
`hair_01 -0.0090`, `hair_04 -0.0060`, `fur_00 -0.0010`, `fur_02 -0.0083`.
El resto mejora o iguala; no hay casos con empeoramiento de halo.

## Máscaras reales locales (proxy, sin ground-truth)

`benchmarks/f09/evaluate_real.py` usa las 11 máscaras `isnet-general-use`
congeladas en F01 (`benchmarks/f01/out/qualitative/...`, ignorado por Git) y
los originales locales. No hay matte GT ni panel humano en esta ejecución, por
lo que las métricas son proxies:

- cobertura y componentes conectados antes/después;
- fracción de píxeles en transición (`0.02 < alpha < 0.98`);
- cambio medio de color en la banda de borde al recomponer sobre blanco, negro
  y magenta (`edge_color_delta`; mide magnitud de cambio, no dirección de
  mejora porque no hay GT);
- latencia mediana y RSS.

Resultados (`benchmarks/f09/results/real-local.json`):

| ID | Tamaño | Sanidad refinada | Cobertura | Componentes | Transición | Edge delta | Mediana ms |
|---|---|---|---|---:|---:|---:|---:|
| 000 | 1257×1280 | OK | 0.2670 → 0.2671 | 1 → 1 | 0.0595 → 0.0602 | 0.0066 | 650.3 |
| 001 | 1034×1280 | OK | 0.2701 → 0.2700 | 11 → 7 | 0.0587 → 0.0596 | 0.0093 | 536.5 |
| 002 | 1280×960 | OK | 0.3119 → 0.3118 | 2 → 2 | 0.0179 → 0.0205 | 0.0167 | 524.9 |
| 003 | 1046×1280 | OK | 0.3664 → 0.3663 | 9 → 3 | 0.1657 → 0.1682 | 0.0115 | 547.3 |
| 004 | 803×1280 | OK | 0.2297 → 0.2297 | 1 → 1 | 0.0158 → 0.0168 | 0.0293 | 408.2 |
| 005 | 853×1280 | OK | 0.2959 → 0.2958 | 38 → 25 | 0.1565 → 0.1592 | 0.0198 | 403.0 |
| 006 | 1280×853 | OK | 0.1027 → 0.1031 | 39 → 17 | 0.1031 → 0.1074 | 0.0193 | 425.5 |
| 007 | 1280×1025 | OK | 0.2189 → 0.2188 | 6 → 4 | 0.0142 → 0.0150 | 0.0261 | 504.7 |
| 008 | 1280×853 | OK | 0.0671 → 0.0669 | 33 → 31 | 0.0570 → 0.0643 | 0.0128 | 434.7 |
| 009 | 1280×853 | Fallo: `coverage_low` (base inválida) | 0.0013 → 0.0012 | 46 → 20 | 0.1453 → 0.1456 | 0.0010 | 418.8 |
| 010 | 1280×584 | Fallo: `too_many_components` → fallback | 0.0688 → 0.0679 | 431 → 270 | 0.2621 → 0.2647 | 0.0097 | 288.7 |

- 9/11 OK; `009` habría devuelto `INVALID_OUTPUT` en la ruta real porque la
  máscara base ya incumple la cobertura mínima; `010` devuelve la máscara base
  sin refinar (`refined=False`) con log `refinement_fallback`.
- Componentes totales `617 → 381`; cobertura prácticamente estable.
- Refinado p50 `434.7 ms`, p95 `650.3 ms` a ~1280 px; dentro del presupuesto
  global (inferencia p95 ~1.68 s + refinado, objetivo CPU 15 s).

## Perfilado CPU/memoria

Perfil del refinado por escalas (caso sintético representativo, mediana de 2
pasadas en `evaluate_real.py`):

| Tamaño | Refinado mediano | RSS delta |
|---:|---:|---:|
| 2048×2048 | 1886.1 ms | +3.6 MB |
| 4096×4096 | 8197.2 ms | -3.1 MB |

Desglose de etapas a 2048 px (diagnóstico local): cleanup `0.047 s`, erode
`0 s` (off), feather `0.028 s`, guided `0.768 s`, despill `1.014 s`, total
`1.857 s`. A 256 px `0.024 s`; a 1024 px `0.415 s`. El coste dominante es el
despill (blur gaussiano ponderado) y el filtro guiado; ambos son O(N) y no
retienen memoria entre peticiones.

El servicio limita la salida a 2048 px (`max_edge`), así que 4096 px no forma
parte del camino de producción actual; queda medido para F14.

## Evaluación de `pymatting` (opcional, pospuesta)

`benchmarks/f09/evaluate_matting.py` + `results/matting-evaluation.json`:

- `pymatting 1.1.16` ya está instalado transitivamente por `rembg[cpu]`; no se
  añade dependencia directa.
- Trimap reproducible: base `>= 0.75` primer plano, `<= 0.25` fondo, resto
  desconocido; `estimate_alpha_cf` + `estimate_foreground_ml`.
- A 256 px sobre los 24 casos:

| Método | IoU | Boundary F1 | S-measure | Halo | Tiempo mediano |
|---|---:|---:|---:|---:|---:|
| `pymatting` | 0.9203 | 0.8301 | 0.9470 | 0.0444 | alpha 0.016 s + fg 0.009 s |
| `f09.1` | 0.9658 | 0.8960 | 0.9488 | 0.0703 | 0.024 s |

- Escalado en `fur_00`:

| Tamaño | `pymatting` alpha+fg | Boundary F1 | Halo | RSS delta | `f09.1` |
|---:|---:|---:|---:|---:|---:|
| 256 | 0.02 + 0.01 s | 0.8408 | 0.0486 | +3.9 MB | 0.02 s |
| 512 | 0.08 + 0.03 s | 0.7218 | 0.0652 | +4.6 MB | 0.10 s |
| 1024 | 0.39 + 0.14 s | 0.5500 | 0.0729 | +7.1 MB | 0.41 s |
| 2048 | 3.47 + 0.44 s | 0.3836 | 0.0731 | +32.0 MB | 1.90 s |

A 256 px con trimap más estrecho (`0.85/0.15`) llega a mejorar bastante en
sintético, pero un caso de cristal no converge con el solver por defecto y el
coste/beneficio global no justifica integrarlo en el MVP. En 1024/2048 el
solver presenta avisos de Cholesky y la calidad frente a GT empeora o es mixta.
Queda como mejora opcional futura (modo calidad / GPU) con evaluación
reproducible.

## Pruebas y verificación

- `services/ai/tests/test_alpha_refinement.py`: componentes 8-conexas,
  limpieza/agujeros, protección de estructuras finas, escalado de umbrales,
  erode, guiado determinista, despill y skip sin núcleo, razones de sanidad,
  mismatch de tamaño y parámetros congelados.
- `services/ai/tests/test_quality_metrics.py`: IoU, MAE, boundary F1,
  S-measure, edge band y error de color de borde.
- `services/ai/tests/test_image_processing.py`: fallback por excepción y por
  sanidad con logs, base inválida sin refinar, entrada 4K con transparencia
  normalizada y refinado a 2048.
- `services/ai/tests/test_golden_regression.py`: regresión golden-image con
  umbral sobre las 24 referencias.
- `test_real_local_model_smoke` (gated `CUTLY_AI_RUN_MODEL_TESTS=1`): valida
  proveedor real + refinado extremo a extremo con pesos reales.
- Resultado local: `157 passed, 1 skipped`, cobertura `93.72%`; Ruff y mypy
  limpios; smoke real ejecutado con `CUTLY_AI_RUN_MODEL_TESTS=1` en verde.

## Comandos reproducibles

```powershell
services/ai/.venv/Scripts/python.exe benchmarks/f09/evaluate_golden.py
services/ai/.venv/Scripts/python.exe benchmarks/f09/evaluate_real.py
services/ai/.venv/Scripts/python.exe benchmarks/f09/evaluate_matting.py
```

`evaluate_real.py` usa datos locales ignorados por Git y termina sin fallar si
no existen; JSON/PNG versionados en `benchmarks/f09/` sirven como evidencia
actual.

## Limitaciones y diferidos

- Panel humano ciego con ≥2 evaluadores y reejecución cuantitativa con GT real
  (P3M-10K u otro dataset con licencia) quedan diferidos a F18/R-20 por falta de
  datos/etiquetado en el repositorio.
- Mediciones de latencia/memoria en VM cloud real: diferidas a F18; las cifras
  actuales son de este entorno local.
- Matting opcional `pymatting`: pospuesto en MVP; revisar si F14 habilita
  presupuesto/segmentación por teselas o modo calidad en GPU.
- No hay daemon Docker local; build y Trivy de `ai-image` se validan en CI.
- `docs/` está excluido de Git; la documentación local se actualiza fuera del
  commit.
