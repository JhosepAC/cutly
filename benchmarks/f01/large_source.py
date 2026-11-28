#!/usr/bin/env python3
"""Measure the full pipeline on a large source image.

``benchmark.py`` measures inference after the image has already been decoded and
resized to 2048 px. This script adds the missing cost: decoding a 20 MP source,
downscaling it and then running the model. Each model runs in its own process so
RSS is not contaminated by another ONNX session.
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import time
from pathlib import Path

import psutil
from PIL import Image
from rembg import new_session, remove

from benchmark import MemorySampler, resize_for_inference, sha256_file

Image.MAX_IMAGE_PIXELS = 40_000_000


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", required=True, type=Path)
    parser.add_argument("--model", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--max-edge", type=int, default=2048)
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--affinity", default="")
    parser.add_argument("--threads", type=int, default=0)
    args = parser.parse_args()

    if args.affinity:
        cpus = [int(x) for x in args.affinity.split(",") if x.strip()]
        psutil.Process().cpu_affinity(cpus)
    if args.threads:
        for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
            os.environ[key] = str(args.threads)

    data = args.image.read_bytes()
    load_start = time.perf_counter()
    session = new_session(args.model)
    load_seconds = time.perf_counter() - load_start

    # Warm the session with a small image so the first measured run is not
    # dominated by lazy initialisation.
    warm_bytes, _, _ = resize_for_inference(data, 512, 512)
    remove(warm_bytes, session=session, only_mask=True, post_process_mask=False)

    records = []
    for _ in range(args.repeats):
        sampler = MemorySampler()
        sampler.start()
        start = time.perf_counter()
        prepared, original_size, inference_size = resize_for_inference(
            data, args.max_edge, 0
        )
        after_resize = time.perf_counter()
        remove(prepared, session=session, only_mask=True, post_process_mask=False)
        end = time.perf_counter()
        sampler.stop()
        records.append(
            {
                "decode_resize_s": round(after_resize - start, 4),
                "inference_s": round(end - after_resize, 4),
                "total_s": round(end - start, 4),
                "rss_peak_mb": round(sampler.peak / 1024**2, 1),
            }
        )

    summary = {
        "model": args.model,
        "image": str(args.image),
        "image_sha256": sha256_file(args.image),
        "image_bytes": len(data),
        "original_size": list(original_size),
        "inference_size": list(inference_size),
        "max_edge": args.max_edge,
        "repeats": args.repeats,
        "affinity": psutil.Process().cpu_affinity(),
        "threads_env": args.threads or None,
        "load_seconds": round(load_seconds, 3),
        "python": sys.version,
        "onnxruntime": __import__("onnxruntime").__version__,
        "rembg": getattr(__import__("rembg"), "__version__", None),
        "decode_resize_p50_s": round(
            statistics.median(r["decode_resize_s"] for r in records), 4
        ),
        "inference_p50_s": round(
            statistics.median(r["inference_s"] for r in records), 4
        ),
        "total_p50_s": round(statistics.median(r["total_s"] for r in records), 4),
        "total_p95_s": round(
            sorted(r["total_s"] for r in records)[-1], 4
        ),
        "rss_peak_mb": round(max(r["rss_peak_mb"] for r in records), 1),
        "runs": records,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
