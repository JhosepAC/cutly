"""Evaluación local de F09 con máscaras reales de isnet y perfilado 2048/4096.

No forma parte de la suite normal: usa las máscaras reales de la evaluación
cualitativa de F01 (`benchmarks/f01/out/qualitative`) y los originales locales.
Si no existen, termina con un resumen vacío sin fallar la CI.

Métricas proxy (no hay ground-truth matte en el set cualitativo):
- cobertura y componentes conectados antes/después;
- fracción de píxeles de transición (0,02 < alpha < 0,98);
- cambio de color en la banda de borde al recomponer sobre blanco/negro/magenta
  (proxy de despill/halo, no una medida perceptual);
- latencia y RSS pico; perfilado a 2048 y 4096 con una máscara escalada.
"""

from __future__ import annotations

import json
import statistics
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SERVICE_AI = ROOT / "services" / "ai"
for path in (SERVICE_AI, ROOT):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

from app.alpha_refinement import (  # noqa: E402
    DEFAULT_REFINEMENT,
    analyze_mask_components,
    refine_mask,
    sanity_check_mask,
)
from app.config import Settings  # noqa: E402
from benchmarks.f09.golden_cases import composite_over  # noqa: E402

F01_OUT = ROOT / "benchmarks" / "f01" / "out" / "qualitative" / "isnet-general-use" / "masks"
F01_MANIFEST = ROOT / "benchmarks" / "f01" / "data" / "qualitative" / "manifest.json"
F01_IMAGES = ROOT / "benchmarks" / "f01" / "data" / "qualitative" / "images"
F01_REVIEW_ORIGINALS = ROOT / "benchmarks" / "f01" / "out" / "qualitative" / "review" / "originals"
RESULTS_DIR = Path(__file__).resolve().parent / "results"
BACKGROUNDS = ((255, 255, 255), (12, 14, 18), (214, 48, 132))
SETTINGS = Settings(_env_file=None, environment="test", provider="fake")


def _rss_mb() -> float | None:
    try:
        import psutil

        return round(psutil.Process().memory_info().rss / (1024 * 1024), 1)
    except Exception:  # noqa: BLE001 - perfilado opcional
        return None


def _load_original(image_id: str) -> Path | None:
    for candidate in (F01_IMAGES / f"{image_id}.jpg", F01_REVIEW_ORIGINALS / f"{image_id}.jpg"):
        if candidate.is_file():
            return candidate
    return None


def _transition_fraction(alpha: np.ndarray) -> float:
    normalized = alpha.astype(np.float32) / 255.0
    return float(((normalized > 0.02) & (normalized < 0.98)).mean())


def _edge_proxy(
    rgb_before: Image.Image,
    alpha_before: Image.Image,
    rgb_after: Image.Image,
    alpha_after: Image.Image,
) -> float:
    before = np.asarray(alpha_before, dtype=np.float32) / 255.0
    after = np.asarray(alpha_after, dtype=np.float32) / 255.0
    band = ((before > 0.05) & (before < 0.95)) | ((after > 0.05) & (after < 0.95))
    if not band.any():
        return 0.0
    changes: list[float] = []
    for background in BACKGROUNDS:
        comp_before = composite_over(rgb_before, alpha_before, background)
        comp_after = composite_over(rgb_after, alpha_after, background)
        delta = np.abs(comp_before.astype(np.float32) - comp_after.astype(np.float32))
        changes.append(float(delta[band].mean() / 255.0))
    return float(np.mean(changes))


def _profile_scale(image: Image.Image, mask: Image.Image, size: int) -> dict[str, Any]:
    scaled_image = image.resize((size, size), Image.Resampling.LANCZOS)
    scaled_mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    rss_before = _rss_mb()
    timings: list[float] = []
    for _ in range(2):
        started = time.perf_counter()
        refine_mask(scaled_mask, scaled_image)
        timings.append(time.perf_counter() - started)
    rss_after = _rss_mb()
    return {
        "size": size,
        "median_ms": round(statistics.median(timings) * 1000, 1),
        "rss_before_mb": rss_before,
        "rss_after_mb": rss_after,
        "rss_delta_mb": (
            round(rss_after - rss_before, 1)
            if rss_before is not None and rss_after is not None
            else None
        ),
    }


def evaluate() -> dict[str, Any]:
    cases: list[dict[str, Any]] = []
    if not F01_OUT.is_dir():
        return {"available": False, "reason": "sin máscaras reales F01 locales", "cases": []}

    for mask_path in sorted(F01_OUT.glob("*.png")):
        image_id = mask_path.stem
        original_path = _load_original(image_id)
        if original_path is None:
            continue
        with Image.open(mask_path) as opened:
            base_mask = opened.convert("L")
        with Image.open(original_path) as opened:
            rgb = opened.convert("RGB").resize(base_mask.size, Image.Resampling.LANCZOS)

        timings: list[float] = []
        for _ in range(2):
            started = time.perf_counter()
            refined_alpha, refined_rgb = refine_mask(base_mask, rgb)
            timings.append(time.perf_counter() - started)

        base_alpha = np.asarray(base_mask, dtype=np.uint8)
        final_alpha = np.asarray(refined_alpha, dtype=np.uint8)
        sanity = sanity_check_mask(
            refined_alpha,
            min_coverage=SETTINGS.mask_min_coverage,
            max_coverage=SETTINGS.mask_max_coverage,
            min_significant_fraction=SETTINGS.mask_min_significant_fraction,
            max_components=SETTINGS.mask_max_components,
        )
        base_coverage = float((base_alpha >= 128).mean())
        base_components = analyze_mask_components(base_mask)[0]
        final_components, largest = analyze_mask_components(refined_alpha)
        cases.append(
            {
                "id": image_id,
                "size": list(base_mask.size),
                "refined_ok": sanity.ok,
                "sanity_reason": sanity.reason,
                "base_coverage_in_range": (
                    SETTINGS.mask_min_coverage <= base_coverage <= SETTINGS.mask_max_coverage
                ),
                "coverage_before": round(base_coverage, 5),
                "coverage_after": round(float((final_alpha >= 128).mean()), 5),
                "components_before": base_components,
                "components_after": final_components,
                "largest_component_fraction": round(largest / final_alpha.size, 5),
                "transition_fraction_before": round(_transition_fraction(base_alpha), 5),
                "transition_fraction_after": round(_transition_fraction(final_alpha), 5),
                "edge_color_delta": round(
                    _edge_proxy(rgb, base_mask, refined_rgb, refined_alpha), 5
                ),
                "refine_ms_median": round(statistics.median(timings) * 1000, 1),
                "rss_mb": _rss_mb(),
            }
        )

    profile: list[dict[str, Any]] = []
    if cases:
        first = cases[0]
        with Image.open(F01_OUT / f"{first['id']}.png") as opened:
            mask = opened.convert("L")
        original_path = _load_original(first["id"])
        if original_path is not None:
            with Image.open(original_path) as opened:
                image = opened.convert("RGB").resize(mask.size, Image.Resampling.LANCZOS)
            for size in (2048, 4096):
                profile.append(_profile_scale(image, mask, size))

    return {
        "available": True,
        "refinement_version": DEFAULT_REFINEMENT.version,
        "note": (
            "Métricas proxy sobre 11 originales cualitativos y máscaras isnet congeladas de F01; "
            "no hay ground truth ni revisión humana en esta ejecución."
        ),
        "cases": cases,
        "summary": {
            "images": len(cases),
            "refined_ok": sum(1 for case in cases if case["refined_ok"]),
            "base_invalid": sum(1 for case in cases if not case["base_coverage_in_range"]),
            "components_before": sum(case["components_before"] for case in cases),
            "components_after": sum(case["components_after"] for case in cases),
            "refine_ms_p50": round(
                statistics.median(case["refine_ms_median"] for case in cases), 1
            )
            if cases
            else 0.0,
            "refine_ms_p95": round(
                sorted(case["refine_ms_median"] for case in cases)[
                    max(0, int(np.ceil(0.95 * len(cases))) - 1)
                ],
                1,
            )
            if cases
            else 0.0,
        },
        "profile_2048_4096": profile,
    }


def main() -> int:
    report = evaluate()
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    output = RESULTS_DIR / "real-local.json"
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: report[key] for key in ("available", "summary", "profile_2048_4096") if key in report}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
