"""Proveedores de prueba para API y runners sin cargar pesos ONNX."""

from __future__ import annotations

import io
import os
import threading
import time

from PIL import Image

from app.errors import ProviderError, ProviderOutOfMemoryError, ProviderUnavailableError
from app.inference.types import ProviderResult, WorkerConfig, stable_version
from app.providers.base import BackgroundRemovalProvider
from app.providers.fake import make_mask_png


class BaseTestProvider(BackgroundRemovalProvider):
    def __init__(
        self,
        config: WorkerConfig | None = None,
        *,
        model_name: str = "isnet-general-use",
        model_version: str = "abcdef0123456789",
    ) -> None:
        self.model_name = config.model_name if config is not None else model_name
        self.model_version = (
            stable_version(f"test:{config.provider}:{config.model_name}")
            if config is not None
            else model_version
        )

    def load(self) -> None:
        return None

    def warmup(self) -> None:
        return None

    @staticmethod
    def _size(image_png: bytes) -> tuple[int, int]:
        with Image.open(io.BytesIO(image_png)) as image:
            return (image.width, image.height)

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        size = self._size(image_png)
        return ProviderResult(
            mask_png=make_mask_png(size),
            model=self.model_name,
            model_version=self.model_version,
            refined=refine,
        )


class OkProvider(BaseTestProvider):
    pass


class SlowProvider(BaseTestProvider):
    def __init__(self, config: WorkerConfig | None = None, *, delay: float = 0.5) -> None:
        super().__init__(config)
        self.delay = delay

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        time.sleep(self.delay)
        return super().remove_background(image_png, refine=refine)


class BlockingProvider(BaseTestProvider):
    """Bloquea hasta que el test libera el evento, para probar concurrencia."""

    def __init__(self) -> None:
        super().__init__()
        self.started = threading.Event()
        self.release = threading.Event()

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        self.started.set()
        self.release.wait(timeout=5.0)
        return super().remove_background(image_png, refine=refine)


class OomProvider(BaseTestProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        return self._fail(ProviderOutOfMemoryError("sin memoria"))

    @staticmethod
    def _fail(exc: Exception) -> ProviderResult:
        raise exc


class MemoryErrorProvider(BaseTestProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        raise MemoryError("sin memoria")


class BrokenProvider(BaseTestProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        raise ProviderError("fallo simulado del proveedor")


class EmptyMaskProvider(BaseTestProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        size = self._size(image_png)
        return self._mask_result(Image.new("L", size, 0), refine)

    def _mask_result(self, mask: Image.Image, refine: bool) -> ProviderResult:
        output = io.BytesIO()
        mask.save(output, format="PNG")
        return ProviderResult(
            mask_png=output.getvalue(),
            model=self.model_name,
            model_version=self.model_version,
            refined=refine,
        )


class FullMaskProvider(EmptyMaskProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        size = self._size(image_png)
        return self._mask_result(Image.new("L", size, 255), refine)


class InvalidMaskProvider(BaseTestProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        return ProviderResult(
            mask_png=b"not a png",
            model=self.model_name,
            model_version=self.model_version,
            refined=refine,
        )


class WrongSizeMaskProvider(BaseTestProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        width, height = self._size(image_png)
        return ProviderResult(
            mask_png=make_mask_png((max(1, width // 2), max(1, height // 2))),
            model=self.model_name,
            model_version=self.model_version,
            refined=refine,
        )


class UnavailableProvider(BaseTestProvider):
    def load(self) -> None:
        raise ProviderUnavailableError("modelo ausente")


class WarmupFailProvider(BaseTestProvider):
    def warmup(self) -> None:
        raise ProviderUnavailableError("warmup fallido")


class CrashWorkerProvider(BaseTestProvider):
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        os._exit(17)


def create_test_provider(config: WorkerConfig) -> BackgroundRemovalProvider:
    providers: dict[str, type[BaseTestProvider]] = {
        "test-ok": OkProvider,
        "test-oom": OomProvider,
        "test-memory-error": MemoryErrorProvider,
        "test-broken": BrokenProvider,
        "test-empty": EmptyMaskProvider,
        "test-full": FullMaskProvider,
        "test-invalid": InvalidMaskProvider,
        "test-wrong-size": WrongSizeMaskProvider,
        "test-unavailable": UnavailableProvider,
        "test-warmup-fail": WarmupFailProvider,
        "test-crash": CrashWorkerProvider,
    }
    if config.provider == "test-slow":
        return SlowProvider(config, delay=1.0)
    provider_cls = providers.get(config.provider)
    if provider_cls is None:
        raise ProviderUnavailableError(f"proveedor de prueba no soportado: {config.provider}")
    return provider_cls(config)
