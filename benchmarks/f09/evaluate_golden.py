"""Evalúa el refinado F09 sobre el set dorado y comprueba la regresión visual.

Uso:
  uv run --directory services/ai python ../../benchmarks/f09/evaluate_golden.py
  uv run --directory services/ai python ../../benchmarks/f09/evaluate_golden.py --update

`--update` regenera las imágenes de referencia y el manifiesto de baseline. El
modo normal compara contra la referencia con umbral de diferencia y falla si
las métricas agregadas empeoran más que la tolerancia.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SERVICE_AI = ROOT / "services" / "ai"
for path in (SERVICE_AI, ROOT):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

from app.alpha_refinement import DEFAULT_REFINEMENT, refine_mask  # noqa: E402
from app.quality_metrics import (  # noqa: E402
    boundary_f1,
    edge_band,
    edge_color_mae,
    iou,
    mae,
    s_measure,
)
from benchmarks.f09.golden_cases import (  # noqa: E402
    GENERATOR_VERSION,
    GoldenCase,
    build_golden_cases,
    composite_over,
)

GOLDEN_DIR = Path(__file__).resolve().parent / "golden"
RESULTS_DIR = Path(__file__).resolve().parent / "results"
METRIC_TOLERANCE = 0.01
IMAGE_MEAN_DIFF_LIMIT = 0.004
IMAGE_HIGH_DIFF_LIMIT = 0.03


def render_case(case: GoldenCase) -> tuple[Image.Image, Image.Image, Image.Image]:
    """Devuelve (refinado RGBA, alpha refinado, alpha base) para un caso."""
    refined_alpha, refined_rgb = refine_mask(case.baseline_alpha, case.image)
    rgba = refined_rgb.copy()
    rgba.putalpha(refined_alpha)
    return rgba, refined_alpha, case.baseline_alpha


def evaluate_case(case: GoldenCase) -> dict[str, Any]:
    refined_rgba, refined_alpha, baseline_alpha = render_case(case)
    gt_alpha = case.gt_alpha
    edge_mask = edge_band(gt_alpha)

    before = {
        "iou": iou(baseline_alpha, gt_alpha),
        "mae": mae(baseline_alpha, gt_alpha),
        "s_measure": s_measure(baseline_alpha, gt_alpha),
        **boundary_f1(baseline_alpha, gt_alpha),
    }
    after = {
        "iou": iou(refined_alpha, gt_alpha),
        "mae": mae(refined_alpha, gt_alpha),
        "s_measure": s_measure(refined_alpha, gt_alpha),
        **boundary_f1(refined_alpha, gt_alpha),
    }

    halo_before = []
    halo_after = []
    for background in case.new_backgrounds:
        expected = composite_over(case.foreground, gt_alpha, background)
        before_composite = composite_over(case.image, baseline_alpha, background)
        after_composite = composite_over(refined_rgba.convert("RGB"), refined_alpha, background)
        halo_before.append(edge_color_mae(before_composite, expected, edge_mask))
        halo_after.append(edge_color_mae(after_composite, expected, edge_mask))
    before["edge_color_mae"] = float(np.mean(halo_before))
    after["edge_color_mae"] = float(np.mean(halo_after))

    return {
        "id": case.id,
        "category": case.category,
        "seed": case.seed,
        "before": {key: round(value, 6) for key, value in before.items()},
        "after": {key: round(value, 6) for key, value in after.items()},
        "delta": {
            "boundary_f1": round(after["boundary_f1"] - before["boundary_f1"], 6),
            "iou": round(after["iou"] - before["iou"], 6),
            "mae": round(after["mae"] - before["mae"], 6),
            "s_measure": round(after["s_measure"] - before["s_measure"], 6),
            "edge_color_mae": round(after["edge_color_mae"] - before["edge_color_mae"], 6),
        },
    }


def aggregate_rows(rows: list[dict[str, Any]]) -> dict[str, Any]:
    def mean(section: str, metric: str) -> float:
        return float(np.mean([row[section][metric] for row in rows]))

    categories: dict[str, dict[str, float]] = {}
    for category in sorted({row["category"] for row in rows}):
        subset = [row for row in rows if row["category"] == category]
        categories[category] = {
            "boundary_f1_before": round(
                float(np.mean([row["before"]["boundary_f1"] for row in subset])), 6
            ),
            "boundary_f1_after": round(
                float(np.mean([row["after"]["boundary_f1"] for row in subset])), 6
            ),
            "iou_before": round(float(np.mean([row["before"]["iou"] for row in subset])), 6),
            "iou_after": round(float(np.mean([row["after"]["iou"] for row in subset])), 6),
            "s_measure_before": round(
                float(np.mean([row["before"]["s_measure"] for row in subset])), 6
            ),
            "s_measure_after": round(
                float(np.mean([row["after"]["s_measure"] for row in subset])), 6
            ),
            "edge_color_mae_before": round(
                float(np.mean([row["before"]["edge_color_mae"] for row in subset])), 6
            ),
            "edge_color_mae_after": round(
                float(np.mean([row["after"]["edge_color_mae"] for row in subset])), 6
            ),
        }

    summary: dict[str, Any] = {
        "cases": len(rows),
        "refinement_version": DEFAULT_REFINEMENT.version,
        "generator_version": GENERATOR_VERSION,
        "before": {},
        "after": {},
        "delta": {},
        "categories": categories,
    }
    for metric in (
        "boundary_f1",
        "boundary_precision",
        "boundary_recall",
        "iou",
        "mae",
        "s_measure",
        "edge_color_mae",
    ):
        before_mean = mean("before", metric)
        after_mean = mean("after", metric)
        summary["before"][metric] = round(before_mean, 6)
        summary["after"][metric] = round(after_mean, 6)
        summary["delta"][metric] = round(after_mean - before_mean, 6)
    return summary


def diff_metrics(reference: Image.Image, candidate: Image.Image) -> dict[str, float]:
    ref = np.asarray(reference.convert("RGBA"), dtype=np.float32)
    cand = np.asarray(candidate.convert("RGBA"), dtype=np.float32)
    if ref.shape != cand.shape:
        return {"mean_abs_diff": 1.0, "high_diff_fraction": 1.0}
    absolute = np.abs(ref - cand)
    mean_diff = float(absolute.mean() / 255.0)
    high_diff_fraction = float((absolute > 8.0).mean())
    return {
        "mean_abs_diff": round(mean_diff, 6),
        "high_diff_fraction": round(high_diff_fraction, 6),
    }


def run_golden(
    golden_dir: Path = GOLDEN_DIR,
    *,
    update: bool = False,
) -> tuple[dict[str, Any], bool]:
    cases = build_golden_cases()
    rows: list[dict[str, Any]] = []
    regressions: list[str] = []
    golden_dir.mkdir(parents=True, exist_ok=True)
    for case in cases:
        refined_rgba, _, _ = render_case(case)
        row = evaluate_case(case)
        reference_path = golden_dir / f"{case.id}.png"
        if update or not reference_path.exists():
            refined_rgba.save(reference_path, format="PNG", compress_level=6)
            row["image_diff"] = {"mean_abs_diff": 0.0, "high_diff_fraction": 0.0}
        else:
            with Image.open(reference_path) as reference:
                diff = diff_metrics(reference, refined_rgba)
            row["image_diff"] = diff
            if (
                diff["mean_abs_diff"] > IMAGE_MEAN_DIFF_LIMIT
                or diff["high_diff_fraction"] > IMAGE_HIGH_DIFF_LIMIT
            ):
                regressions.append(f"image:{case.id}:{diff}")
        rows.append(row)

    summary = aggregate_rows(rows)
    summary["tolerance"] = {
        "metric": METRIC_TOLERANCE,
        "image_mean_abs_diff": IMAGE_MEAN_DIFF_LIMIT,
        "image_high_diff_fraction": IMAGE_HIGH_DIFF_LIMIT,
    }
    baseline_path = golden_dir / "baseline.json"
    if update or not baseline_path.exists():
        baseline_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    else:
        baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
        for metric in ("boundary_f1", "iou", "s_measure"):
            if summary["after"][metric] < baseline["after"][metric] - METRIC_TOLERANCE:
                regressions.append(
                    f"metric:{metric}:{summary['after'][metric]}<{baseline['after'][metric]}"
                )
        if summary["after"]["edge_color_mae"] > baseline["after"]["edge_color_mae"] + METRIC_TOLERANCE:
            regressions.append("metric:edge_color_mae")
        if summary["before"]["edge_color_mae"] > 0 and (
            summary["after"]["edge_color_mae"] > summary["before"]["edge_color_mae"] + 0.005
        ):
            regressions.append("halo_not_improved")

    summary["rows"] = rows
    return summary, not regressions


def write_outputs(summary: dict[str, Any], golden_dir: Path = GOLDEN_DIR) -> None:
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    output = RESULTS_DIR / "golden-summary.json"
    output.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    cases_manifest = {
        "generator_version": GENERATOR_VERSION,
        "refinement_version": summary["refinement_version"],
        "count": summary["cases"],
        "cases": [
            {"id": row["id"], "category": row["category"], "seed": row["seed"]}
            for row in summary["rows"]
        ],
    }
    (golden_dir / "manifest.json").write_text(
        json.dumps(cases_manifest, indent=2) + "\n", encoding="utf-8"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Golden regression F09")
    parser.add_argument("--update", action="store_true", help="Regenera referencias y baseline")
    args = parser.parse_args()
    summary, ok = run_golden(update=args.update)
    write_outputs(summary)
    print(json.dumps({k: v for k, v in summary.items() if k != "rows"}, indent=2))
    if not ok:
        print("Golden regression FAILED", file=sys.stderr)
        return 1
    print("Golden regression OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
