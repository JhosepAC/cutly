"""Proveedor falso determinista para desarrollo local y tests sin pesos."""

from __future__ import annotations

import io

from PIL import Image, ImageDraw

from app.inference.types import ProviderResult, WorkerConfig, stable_version
from app.providers.base import BackgroundRemovalProvider


def make_mask_png(size: tuple[int, int] = (128, 128)) -> bytes:
    mask = Image.new("L", size, 0)
    draw = ImageDraw.Draw(mask)
    width, height = size
    draw.ellipse(
        (width * 0.2, height * 0.1, width * 0.8, height * 0.9),
        fill=255,
    )
    output = io.BytesIO()
    mask.save(output, format="PNG")
    return output.getvalue()


class FakeProvider(BackgroundRemovalProvider):
    """Genera una máscara elíptica sin cargar ONNX."""

    def __init__(self, config: WorkerConfig) -> None:
        self._loaded = False
        self.model_name = config.model_name
        self.model_version = stable_version(f"fake:{config.model_name}")

    def load(self) -> None:
        self._loaded = True

    def warmup(self) -> None:
        if not self._loaded:
            raise RuntimeError("not loaded")
        self.remove_background(_tiny_png(), refine=False)

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        if not self._loaded:
            raise RuntimeError("not loaded")
        with Image.open(io.BytesIO(image_png)) as image:
            size = image.size
        return ProviderResult(
            mask_png=make_mask_png(size),
            model=self.model_name,
            model_version=self.model_version,
            refined=refine,
        )


def _tiny_png() -> bytes:
    image = Image.new("RGB", (64, 64), (200, 200, 200))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()
