"""Utilidades compartidas por los tests del servicio de IA."""

from __future__ import annotations

import io
from typing import Any

from PIL import Image

from app.config import Settings

TEST_TOKEN = "test-token-0123456789abcdef"


def make_settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "_env_file": None,
        "environment": "test",
        "provider": "fake",
        "service_token": TEST_TOKEN,
        "model_name": "isnet-general-use",
        "inference_timeout_seconds": 5.0,
        "startup_timeout_seconds": 5.0,
        "worker_retry_seconds": 0.2,
        # Los tests de saturación existentes esperan rechazo inmediato; los
        # tests de cola activan explícitamente wait/size.
        "queue_max_wait_seconds": 0.0,
    }
    values.update(overrides)
    return Settings(**values)


def make_png(
    width: int = 128,
    height: int = 128,
    *,
    mode: str = "RGB",
    color: tuple[int, ...] = (200, 60, 60),
) -> bytes:
    image = Image.new(mode, (width, height), color)
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def make_jpeg(
    width: int = 128,
    height: int = 128,
    *,
    exif_orientation: int | None = None,
) -> bytes:
    image = Image.new("RGB", (width, height), (30, 120, 210))
    output = io.BytesIO()
    if exif_orientation is not None:
        exif = Image.Exif()
        exif[0x0112] = exif_orientation
        image.save(output, format="JPEG", exif=exif)
    else:
        image.save(output, format="JPEG")
    return output.getvalue()


def make_webp(width: int = 128, height: int = 128) -> bytes:
    image = Image.new("RGB", (width, height), (20, 180, 90))
    output = io.BytesIO()
    image.save(output, format="WEBP")
    return output.getvalue()


def auth_headers(token: str = TEST_TOKEN, request_id: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {token}"}
    if request_id is not None:
        headers["X-Request-Id"] = request_id
    return headers
