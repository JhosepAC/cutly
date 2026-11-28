#!/usr/bin/env python3
"""Run one background-removal model over the F01 manifest.

Each model is executed in its own process so RSS measurements are not
contaminated by previously loaded ONNX sessions.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import statistics
import time
from pathlib import Path

import psutil
from PIL import Image
from rembg import new_session, remove

Image.MAX_IMAGE_PIXELS = 40_000_000


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


class MemorySampler:
    def __init__(self, interval: float = 0.05) -> None:
        self.interval = interval
        self.peak = 0
        self._process = psutil.Process()
        self._stop = False

    def start(self) -> None:
        import threading

        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def _run(self) -> None:
        while not self._stop:
            rss = self._process.memory_info().rss
            self.peak = max(self.peak, rss)
            time.sleep(self.interval)

    def stop(self) -> None:
        self._stop = True
        self._thread.join(timeout=1)


def resize_for_inference(
    data: bytes, max_edge: int, target_edge: int = 0
) -> tuple[bytes, tuple[int, int], tuple[int, int]]:
    """Return PNG bytes, original size and inference size.

    ``target_edge`` forces the longest side to that value (up- or down-scaling),
    which is how the 2048 px NFR scenario is exercised on a dataset whose
    originals are smaller than 2048 px. Without it, only down-scaling applies.
    """
    image = Image.open(io.BytesIO(data))
    original = image.size
    longest = max(image.size)
    if target_edge and longest != target_edge:
        scale = target_edge / longest
        size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(size, Image.Resampling.LANCZOS)
    elif not target_edge and longest > max_edge:
        scale = max_edge / longest
        size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(size, Image.Resampling.LANCZOS)
    out = io.BytesIO()
    image.convert("RGB").save(out, "PNG", optimize=True)
    return out.getvalue(), original, image.size


def find_model_file(model: str) -> Path | None:
    root = Path.home() / ".rembg" / "models" / model
    candidates = list(root.glob("*.onnx"))
    return candidates[0] if candidates else None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--model", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--repeats", type=int, default=1)
    parser.add_argument("--max-edge", type=int, default=2048)
    parser.add_argument("--target-edge", type=int, default=0)
    parser.add_argument("--affinity", default="")
    parser.add_argument("--threads", type=int, default=0)
    parser.add_argument("--warmup", type=int, default=1)
    parser.add_argument("--save-masks", action="store_true")
    parser.add_argument("--skip-existing", action="store_true")
    args = parser.parse_args()

    if args.affinity:
        cpus = [int(x) for x in args.affinity.split(",") if x.strip()]
        psutil.Process().cpu_affinity(cpus)
    if args.threads:
        for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
            os.environ[key] = str(args.threads)

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    entries = manifest["entries"][: args.limit or None]
    base = args.manifest.parent
    out_dir = args.out / args.model
    out_dir.mkdir(parents=True, exist_ok=True)
    masks_dir = out_dir / "masks"
    if args.save_masks:
        masks_dir.mkdir(exist_ok=True)

    results_path = out_dir / "results.jsonl"
    done = set()
    if args.skip_existing and results_path.exists():
        for line in results_path.read_text(encoding="utf-8").splitlines():
            try:
                done.add(json.loads(line)["image_id"])
            except Exception:
                pass

    model_file = find_model_file(args.model)
    load_start = time.perf_counter()
    session = new_session(args.model)
    load_seconds = time.perf_counter() - load_start

    meta = {
        "model": args.model,
        "rembg": __import__("rembg").__version__ if hasattr(__import__("rembg"), "__version__") else None,
        "onnxruntime": __import__("onnxruntime").__version__,
        "pillow": Image.__version__,
        "numpy": __import__("numpy").__version__,
        "load_seconds": round(load_seconds, 3),
        "model_file": str(model_file) if model_file else None,
        "model_bytes": model_file.stat().st_size if model_file else None,
        "model_sha256": sha256_file(model_file) if model_file else None,
        "affinity": psutil.Process().cpu_affinity(),
        "threads_env": args.threads or None,
        "max_edge": args.max_edge,
        "target_edge": args.target_edge or None,
        "repeats": args.repeats,
        "warmup": args.warmup,
        "python": __import__("sys").version,
        "platform": __import__("platform").platform(),
        "machine": __import__("platform").machine(),
        "processor": __import__("platform").processor(),
        "cpu_count": psutil.cpu_count(),
        "total_ram_gb": round(psutil.virtual_memory().total / 1024**3, 1),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(json.dumps(meta, indent=2), flush=True)

    if args.warmup:
        first = (base / entries[0]["image"]).read_bytes()
        warm_bytes, _, _ = resize_for_inference(first, args.max_edge, args.target_edge)
        remove(warm_bytes, session=session, only_mask=True, post_process_mask=False)
        print("warmup done", flush=True)

    with results_path.open("a", encoding="utf-8") as fh:
        for entry in entries:
            image_id = entry["id"]
            if image_id in done:
                continue
            image_bytes = (base / entry["image"]).read_bytes()
            prepared, original_size, inference_size = resize_for_inference(
                image_bytes, args.max_edge, args.target_edge
            )

            latencies = []
            mask_bytes = b""
            error = None
            rss_before = psutil.Process().memory_info().rss
            sampler = MemorySampler()
            sampler.start()
            for _ in range(args.repeats):
                try:
                    start = time.perf_counter()
                    mask_bytes = remove(
                        prepared,
                        session=session,
                        only_mask=True,
                        post_process_mask=False,
                    )
                    latencies.append(time.perf_counter() - start)
                except Exception as exc:  # noqa: BLE001 - benchmark records failures
                    error = f"{type(exc).__name__}: {exc}"
                    break
            sampler.stop()
            rss_after = psutil.Process().memory_info().rss

            mask_path = None
            if mask_bytes and args.save_masks:
                mask_path = masks_dir / f"{image_id}.png"
                mask_path.write_bytes(mask_bytes)

            record = {
                "model": args.model,
                "image_id": image_id,
                "category": entry.get("category"),
                "ok": error is None,
                "error": error,
                "latency_s": round(statistics.median(latencies), 4) if latencies else None,
                "latency_all_s": [round(x, 4) for x in latencies],
                "rss_before_mb": round(rss_before / 1024**2, 1),
                "rss_peak_mb": round(sampler.peak / 1024**2, 1),
                "rss_after_mb": round(rss_after / 1024**2, 1),
                "original_size": list(original_size),
                "inference_size": list(inference_size),
                "mask_path": str(mask_path.relative_to(out_dir)) if mask_path else None,
                "mask_sha256": hashlib.sha256(mask_bytes).hexdigest() if mask_bytes else None,
            }
            fh.write(json.dumps(record) + "\n")
            fh.flush()
            print(
                f"{args.model} {image_id} ok={record['ok']} "
                f"lat={record['latency_s']}s peak={record['rss_peak_mb']}MB",
                flush=True,
            )


if __name__ == "__main__":
    main()
