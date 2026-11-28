#!/usr/bin/env python3
"""Build the qualitative F01 set from Wikipedia/Commons lead images.

The quantitative benchmark uses P3M-10K portraits. This set adds the
non-portrait cases the product must also survive: pets, products, glass,
logos, low contrast, multiple subjects and large images.

For each concept the lead image of its English Wikipedia article is taken,
then verified on Wikimedia Commons. Only licences that allow commercial reuse
(CC0, public domain, CC BY, CC BY-SA) are accepted. Every file keeps its
title, author, licence and source URL in the manifest. Images are evaluation
data and are not committed.
"""

from __future__ import annotations

import argparse
import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

WIKI_API = "https://en.wikipedia.org/w/api.php"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "CutlyF01Benchmark/1.0 (local model evaluation) python-urllib"

ALLOWED = re.compile(
    r"^(CC0|Public domain|PD|CC BY(-SA)? \d\.\d|CC BY(-SA)?$)", re.IGNORECASE
)
DENIED = re.compile(r"(NC|ND|NonCommercial|NoDeriv)", re.IGNORECASE)

CONCEPTS: dict[str, list[str]] = {
    "pets": ["Dog", "Cat", "Rabbit"],
    "products": ["Sneakers", "Headphones", "Perfume bottle"],
    "glass": ["Wine glass", "Bottle"],
    "logos": ["Neon sign", "Storefront"],
    "low_contrast": ["Fog", "Flower"],
    "multiple_subjects": ["Crowd", "Flock (birds)"],
    "large": ["Mountain", "Skyline"],
}


def api_get(base: str, params: dict, attempts: int = 3) -> dict:
    params = {**params, "format": "json"}
    url = f"{base}?{urllib.parse.urlencode(params)}"
    last: Exception | None = None
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=45) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001 - retry transient errors
            last = exc
            time.sleep(8 + attempt * 6)
    raise RuntimeError(f"API request failed: {last}")


def license_ok(metadata: dict) -> tuple[bool, str]:
    short = (metadata.get("LicenseShortName") or {}).get("value", "")
    if not short:
        return False, ""
    if DENIED.search(short):
        return False, short
    return bool(ALLOWED.search(short)), short


def clean_html(value: str) -> str:
    return re.sub(r"<[^>]+>", "", value or "").strip()


def lead_image(concept: str) -> tuple[str, str] | None:
    data = api_get(
        WIKI_API,
        {
            "action": "query",
            "titles": concept,
            "prop": "pageimages",
            "pithumbsize": "1280",
            "redirects": "1",
        },
    )
    pages = (data.get("query") or {}).get("pages") or {}
    for page in pages.values():
        pageimage = page.get("pageimage")
        thumbnail = (page.get("thumbnail") or {}).get("source")
        if pageimage and thumbnail:
            return pageimage, thumbnail
    return None


def commons_info(filename: str) -> dict | None:
    data = api_get(
        COMMONS_API,
        {
            "action": "query",
            "titles": f"File:{filename}",
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "1280",
        },
    )
    pages = (data.get("query") or {}).get("pages") or {}
    for page in pages.values():
        info = (page.get("imageinfo") or [{}])[0]
        if not info:
            return None
        metadata = info.get("extmetadata") or {}
        ok, short = license_ok(metadata)
        if not ok:
            return None
        if info.get("mime") not in {"image/jpeg", "image/png", "image/webp"}:
            return None
        return {
            "title": page.get("title", ""),
            "page_url": info.get("descriptionurl"),
            "download_url": info.get("thumburl") or info.get("url"),
            "width": info.get("width"),
            "height": info.get("height"),
            "license": short,
            "license_url": (metadata.get("LicenseUrl") or {}).get("value", ""),
            "artist": clean_html((metadata.get("Artist") or {}).get("value", "")),
            "credit": clean_html((metadata.get("Credit") or {}).get("value", "")),
        }
    return None


def download_image(url: str, path: Path, max_edge: int = 2048, attempts: int = 3) -> None:
    last: Exception | None = None
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                raw = response.read()
            image = Image.open(io.BytesIO(raw)).convert("RGB")
            if max(image.size) > max_edge:
                scale = max_edge / max(image.size)
                size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
                image = image.resize(size, Image.Resampling.LANCZOS)
            image.save(path, "JPEG", quality=92)
            return
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(8 + attempt * 8)
    raise RuntimeError(f"download failed: {last}")


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()

    images_dir = args.out / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    entries: list[dict] = []

    def write_manifest() -> None:
        manifest = {
            "dataset": "Wikipedia lead images, verified on Wikimedia Commons",
            "license_policy": "CC0, public domain, CC BY, CC BY-SA; no NC/ND",
            "note": "Evaluation data only; images are not committed to the repository.",
            "count": len(entries),
            "entries": entries,
        }
        (args.out / "manifest.json").write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
        )

    counter = 0
    for category, concepts in CONCEPTS.items():
        for concept in concepts:
            try:
                lead = lead_image(concept)
                if not lead:
                    print(f"no lead image for {concept}", flush=True)
                    continue
                filename, _ = lead
                info = commons_info(filename)
                if not info or not info.get("download_url"):
                    print(f"no commercially licensed Commons image for {concept}", flush=True)
                    continue
                image_id = f"{counter:03d}"
                path = images_dir / f"{image_id}.jpg"
                download_image(info["download_url"], path)
                entries.append(
                    {
                        "id": image_id,
                        "category": category,
                        "concept": concept,
                        "image": f"images/{image_id}.jpg",
                        "title": info["title"],
                        "creator": info["artist"],
                        "credit": info["credit"],
                        "license": info["license"],
                        "license_url": info["license_url"],
                        "page_url": info["page_url"],
                        "source": "wikimedia",
                        "source_width": info["width"],
                        "source_height": info["height"],
                        "note": (
                            "Qualitative set: no ground-truth matte. Trademark "
                            "rights may still apply to logos."
                        ),
                    }
                )
                counter += 1
                write_manifest()
                print(
                    f"{category} {image_id} {concept}: {info['title']} ({info['license']})",
                    flush=True,
                )
            except Exception as exc:  # noqa: BLE001 - best effort per concept
                print(f"failed for {concept}: {exc}", flush=True)
            time.sleep(3.0)

    write_manifest()
    print(f"wrote {len(entries)} images to {args.out}", flush=True)


if __name__ == "__main__":
    main()
