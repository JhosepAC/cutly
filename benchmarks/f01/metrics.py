#!/usr/bin/env python3
"""Compute mask-quality metrics for the F01 benchmark.

Metrics are computed against the P3M-10K alpha mattes:

* MAE        - mean absolute alpha error, 0 (perfect) .. 1.
* IoU        - intersection over union of the binary masks at alpha >= 0.5.
* BoundaryF1 - F1 of the 1 px boundaries, matched within a tolerance
               (default 2 px), following the usual boundary-F1 protocol.
* Coverage   - difference between predicted and ground-truth foreground
               fraction (signed; positive means over-segmentation).

Predicted masks are resized to the ground-truth resolution before comparison.
"""

from __future__ import annotations

import argparse
import csv
import json
import statistics
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageFilter

THRESHOLD = 128


def load_mask(path: Path) -> Image.Image:
    image = Image.open(path)
    if image.mode != "L":
        image = image.convert("L")
    return image


def boundary(mask: Image.Image, tolerance: int) -> Image.Image:
    """Return a binary edge image dilated by ``tolerance`` pixels."""
    binary = mask.point(lambda v: 255 if v >= THRESHOLD else 0, mode="L")
    eroded = binary.filter(ImageFilter.MinFilter(3))
    edge = ImageChops.difference(binary, eroded)
    if tolerance > 0:
        edge = edge.filter(ImageFilter.MaxFilter(2 * tolerance + 1))
    return edge


def binary_array(mask: Image.Image) -> np.ndarray:
    return np.asarray(mask.point(lambda v: 255 if v >= THRESHOLD else 0, mode="L")) > 0


def compare(pred_path: Path, gt_path: Path, tolerance: int = 2) -> dict:
    pred = load_mask(pred_path)
    gt = load_mask(gt_path)
    if pred.size != gt.size:
        pred = pred.resize(gt.size, Image.Resampling.BILINEAR)

    pred_arr = np.asarray(pred, dtype=np.float32) / 255.0
    gt_arr = np.asarray(gt, dtype=np.float32) / 255.0

    mae = float(np.mean(np.abs(pred_arr - gt_arr)))

    pred_bin = pred_arr >= 0.5
    gt_bin = gt_arr >= 0.5
    intersection = np.logical_and(pred_bin, gt_bin).sum()
    union = np.logical_or(pred_bin, gt_bin).sum()
    iou = float(intersection / union) if union else 1.0

    pred_edge = boundary(pred, tolerance)
    gt_edge = boundary(gt, tolerance)
    pe = np.asarray(pred_edge) > 0
    ge = np.asarray(gt_edge) > 0
    # Tolerance already applied by dilation, so this is a direct overlap count.
    pred_hit = np.logical_and(pe, ge).sum()
    precision = float(pred_hit / pe.sum()) if pe.sum() else 1.0
    recall = float(pred_hit / ge.sum()) if ge.sum() else 1.0
    boundary_f1 = (
        2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    )

    pred_cov = float(pred_bin.mean())
    gt_cov = float(gt_bin.mean())

    return {
        "mae": round(mae, 6),
        "iou": round(iou, 6),
        "boundary_f1": round(boundary_f1, 6),
        "boundary_precision": round(precision, 6),
        "boundary_recall": round(recall, 6),
        "pred_coverage": round(pred_cov, 6),
        "gt_coverage": round(gt_cov, 6),
        "coverage_delta": round(pred_cov - gt_cov, 6),
    }


def aggregate(records: list[dict], failures: int, total: int) -> dict:
    latencies = sorted(r["latency_s"] for r in records if r.get("latency_s") is not None)
    peaks = [r["rss_peak_mb"] for r in records if r.get("rss_peak_mb")]

    def pct(values: list[float], q: float) -> float | None:
        if not values:
            return None
        index = min(len(values) - 1, max(0, int(round(q * (len(values) - 1)))))
        return round(values[index], 4)

    def mean(key: str) -> float | None:
        values = [r[key] for r in records if r.get(key) is not None]
        return round(statistics.fmean(values), 6) if values else None

    def median(key: str) -> float | None:
        values = [r[key] for r in records if r.get(key) is not None]
        return round(statistics.median(values), 6) if values else None

    return {
        "images_evaluated": len(records),
        "failures": failures,
        "failure_rate": round(failures / total, 4) if total else None,
        "latency_p50_s": pct(latencies, 0.50),
        "latency_p95_s": pct(latencies, 0.95),
        "latency_max_s": round(latencies[-1], 4) if latencies else None,
        "rss_peak_mb": round(max(peaks), 1) if peaks else None,
        "mae_mean": mean("mae"),
        "iou_mean": mean("iou"),
        "boundary_f1_mean": mean("boundary_f1"),
        "boundary_f1_median": median("boundary_f1"),
        "coverage_delta_mean": mean("coverage_delta"),
        "coverage_delta_abs_mean": (
            round(statistics.fmean(abs(r["coverage_delta"]) for r in records), 6)
            if records
            else None
        ),
    }


def process_model(model_dir: Path, manifest: dict, out_dir: Path, tolerance: int) -> dict | None:
    results_path = model_dir / "results.jsonl"
    if not results_path.exists():
        print(f"skip {model_dir.name}: no results.jsonl")
        return None

    raw = [json.loads(line) for line in results_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    # A resumed run can append the same image again. Keep the first record per
    # image so latency aggregates are not double-counted.
    deduped: dict[str, dict] = {}
    for record in raw:
        deduped.setdefault(record["image_id"], record)
    raw = list(deduped.values())
    by_id = {entry["id"]: entry for entry in manifest["entries"]}
    base = Path(manifest["_base"])

    rows = []
    failures = 0
    for record in raw:
        if not record.get("ok"):
            failures += 1
            continue
        mask_rel = record.get("mask_path")
        if not mask_rel:
            failures += 1
            continue
        entry = by_id.get(record["image_id"])
        if entry is None:
            continue
        pred_path = model_dir / mask_rel
        gt_path = base / entry["mask"]
        if not pred_path.exists() or not gt_path.exists():
            failures += 1
            continue
        metrics = compare(pred_path, gt_path, tolerance)
        rows.append(
            {
                "model": model_dir.name,
                "image_id": record["image_id"],
                "category": record.get("category"),
                "latency_s": record.get("latency_s"),
                "rss_peak_mb": record.get("rss_peak_mb"),
                **metrics,
            }
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    csv_path = out_dir / f"{model_dir.name}.csv"
    if rows:
        with csv_path.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)

    summary = {
        "model": model_dir.name,
        "tolerance_px": tolerance,
        **aggregate(rows, failures, len(raw)),
    }
    (out_dir / f"{model_dir.name}.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--results", required=True, type=Path, help="Directory containing <model>/results.jsonl")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--tolerance", type=int, default=2)
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    manifest["_base"] = str(args.manifest.parent)

    summaries = []
    for model_dir in sorted(p for p in args.results.iterdir() if p.is_dir()):
        summary = process_model(model_dir, manifest, args.out, args.tolerance)
        if summary:
            summaries.append(summary)
            print(json.dumps(summary, indent=2))

    (args.out / "summary.json").write_text(
        json.dumps(summaries, indent=2), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
