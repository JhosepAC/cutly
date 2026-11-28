#!/usr/bin/env python3
"""Consolidate F01 metrics into small, committable evidence files.

Reads the per-configuration metric summaries and the qualitative run logs,
then writes ``results/summary.json`` and ``results/summary.csv``. Images and
masks stay in the gitignored ``out/`` directory.
"""

from __future__ import annotations

import csv
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
RESULTS = ROOT / "results"

CONFIGS = {
    "native": OUT / "metrics" / "native" / "summary.json",
    "2cpu_threads2": OUT / "metrics" / "2cpu-t2" / "summary.json",
    "2cpu_affinity_only": OUT / "metrics" / "2cpu" / "summary.json",
    "smt_affinity_only": OUT / "metrics" / "smt" / "summary.json",
}


def load_summary(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def large_source_stats(results_dir: Path) -> dict:
    stats = {}
    for path in sorted(results_dir.glob("large-source-*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        stats[data["model"]] = {
            "image": Path(data["image"]).name,
            "image_sha256": data["image_sha256"],
            "original_size": data["original_size"],
            "inference_size": data["inference_size"],
            "decode_resize_p50_s": data["decode_resize_p50_s"],
            "inference_p50_s": data["inference_p50_s"],
            "total_p50_s": data["total_p50_s"],
            "total_p95_s": data["total_p95_s"],
            "rss_peak_mb": data["rss_peak_mb"],
        }
    return stats


def qualitative_stats(results_dir: Path) -> dict:
    stats = {}
    for model_dir in sorted(p for p in results_dir.iterdir() if p.is_dir() and p.name != "review"):
        path = model_dir / "results.jsonl"
        if not path.exists():
            continue
        records = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
        deduped: dict[str, dict] = {}
        for record in records:
            deduped.setdefault(record["image_id"], record)
        records = list(deduped.values())
        latencies = sorted(r["latency_s"] for r in records if r.get("ok") and r.get("latency_s"))
        peaks = [r["rss_peak_mb"] for r in records if r.get("rss_peak_mb")]
        stats[model_dir.name] = {
            "images": len(records),
            "failures": sum(1 for r in records if not r.get("ok")),
            "latency_p50_s": round(statistics.median(latencies), 4) if latencies else None,
            "latency_p95_s": round(latencies[min(len(latencies) - 1, int(round(0.95 * (len(latencies) - 1))))], 4) if latencies else None,
            "rss_peak_mb": round(max(peaks), 1) if peaks else None,
        }
    return stats


def main() -> None:
    RESULTS.mkdir(parents=True, exist_ok=True)
    quantitative = {name: load_summary(path) for name, path in CONFIGS.items()}

    summary = {
        "generated": "2026-11-27",
        "hardware": {
            "cpu": "Intel Core i7-12700KF (12 cores / 20 logical threads)",
            "ram_gb": 31.8,
            "os": "Windows 11 Pro 10.0.26300",
            "python": "3.12.2",
            "rembg": "2.0.88",
            "onnxruntime": "1.32.0",
            "note": (
                "2 vCPU is emulated with CPU affinity plus OMP/intra-op threads=2. "
                "It is a proxy, not a cloud VM measurement."
            ),
        },
        "quantitative": quantitative,
        "qualitative": qualitative_stats(OUT / "qualitative"),
        "large_source": large_source_stats(RESULTS),
    }
    (RESULTS / "summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    rows = []
    for config, models in quantitative.items():
        for model in models:
            rows.append(
                {
                    "config": config,
                    "model": model["model"],
                    "images": model["images_evaluated"],
                    "iou_mean": model["iou_mean"],
                    "boundary_f1_mean": model["boundary_f1_mean"],
                    "mae_mean": model["mae_mean"],
                    "latency_p50_s": model["latency_p50_s"],
                    "latency_p95_s": model["latency_p95_s"],
                    "rss_peak_mb": model["rss_peak_mb"],
                    "failure_rate": model["failure_rate"],
                }
            )
    with (RESULTS / "summary.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    print(f"wrote {RESULTS / 'summary.json'}")
    print(f"wrote {RESULTS / 'summary.csv'}")


if __name__ == "__main__":
    main()
