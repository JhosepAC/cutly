#!/usr/bin/env python3
"""Extract a deterministic sample from the P3M-10K test split.

P3M-10K is distributed under the MIT license by its original authors
(Jizhizi Li et al.). Images are face-blurred portraits with alpha mattes.
The extracted images are evaluation data and must not be committed.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path

import pyarrow.parquet as pq
from PIL import Image

DATASET = "nobg/P3M-10K"
SPLIT = "P3M_500_P"
SOURCE_URL = (
    "https://huggingface.co/datasets/nobg/P3M-10K/resolve/main/"
    "data/P3M_500_P-00000-of-00001.parquet"
)
CITATION = (
    "Jizhizi Li, Sihan Ma, Xin Zhang, Dacheng Tao. "
    "Privacy-Preserving Portrait Matting. ACM MM, 2021."
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--parquet", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--count", type=int, default=60)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    images_dir = args.out / "images"
    masks_dir = args.out / "masks"
    images_dir.mkdir(exist_ok=True)
    masks_dir.mkdir(exist_ok=True)

    table = pq.read_table(args.parquet, columns=["image", "mask"])
    total = table.num_rows
    if args.count > total:
        raise SystemExit(f"requested {args.count} rows but only {total} exist")

    # Deterministic, spread across the whole split instead of taking the first N.
    step = total / args.count
    indices = sorted({min(total - 1, int(i * step)) for i in range(args.count)})

    entries = []
    for n, index in enumerate(indices):
        row = table.slice(index, 1).to_pylist()[0]
        image_bytes = row["image"]["bytes"]
        mask_bytes = row["mask"]["bytes"]
        if not image_bytes or not mask_bytes:
            raise SystemExit(f"row {index} has no image or mask bytes")

        image = Image.open(io.BytesIO(image_bytes))
        mask = Image.open(io.BytesIO(mask_bytes))
        image_id = f"{n:03d}"
        image_path = images_dir / f"{image_id}.png"
        mask_path = masks_dir / f"{image_id}.png"
        image.convert("RGB").save(image_path, "PNG", optimize=True)
        mask.convert("L").save(mask_path, "PNG", optimize=True)

        entries.append(
            {
                "id": image_id,
                "row": index,
                "source_path": row["image"].get("path") or row["mask"].get("path"),
                "image": f"images/{image_id}.png",
                "mask": f"masks/{image_id}.png",
                "width": image.width,
                "height": image.height,
                "image_sha256": sha256(image_bytes),
                "mask_sha256": sha256(mask_bytes),
                "category": "portrait",
            }
        )

    manifest = {
        "dataset": DATASET,
        "split": SPLIT,
        "source_url": SOURCE_URL,
        "license": "MIT",
        "citation": CITATION,
        "note": (
            "Face-blurred portraits with alpha mattes. Evaluation data only; "
            "do not redistribute the images. See the dataset release agreement."
        ),
        "count": len(entries),
        "entries": entries,
    }
    (args.out / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"wrote {len(entries)} images to {args.out}")


if __name__ == "__main__":
    main()
