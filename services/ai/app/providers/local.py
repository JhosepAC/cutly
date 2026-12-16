"""Proveedor local `rembg` + ONNX Runtime (baseline F01: isnet-general-use)."""

from __future__ import annotations

import hashlib
import hmac
import io
import os
from pathlib import Path
from typing import Any

from PIL import Image

from app.errors import ProviderError, ProviderOutOfMemoryError, ProviderUnavailableError
from app.inference.types import ProviderResult, WorkerConfig
from app.providers.base import BackgroundRemovalProvider


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _warmup_png() -> bytes:
    image = Image.new("RGB", (64, 64), (190, 190, 190))
    for x in range(20, 44):
        for y in range(20, 44):
            image.putpixel((x, y), (40, 90, 200))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


class LocalRembgProvider(BackgroundRemovalProvider):
    """Adaptador local sobre el mismo pipeline medido en F01."""

    def __init__(self, config: WorkerConfig) -> None:
        self._config = config
        self.model_name = config.model_name
        self.model_version = config.model_sha256
        self._session: Any | None = None

    def load(self) -> None:
        model_path = self._config.model_path
        if not model_path.is_file():
            raise ProviderUnavailableError("modelo no encontrado en la ruta configurada")

        actual = sha256_file(model_path)
        if not hmac.compare_digest(actual, self._config.model_sha256.lower()):
            raise ProviderUnavailableError("checksum SHA-256 del modelo no coincide")

        # rembg resuelve `REMBG_HOME/models/<modelo>/<modelo>.onnx`; forzamos
        # nuestra ruta y evitamos que un U2NET_HOME heredado la redirija.
        os.environ["REMBG_HOME"] = self._config.rembg_home
        os.environ.pop("U2NET_HOME", None)
        os.environ.setdefault("OMP_NUM_THREADS", str(self._config.onnx_threads))

        import onnxruntime as ort
        from rembg import new_session

        options = ort.SessionOptions()
        options.intra_op_num_threads = self._config.onnx_threads
        options.inter_op_num_threads = 1
        try:
            self._session = new_session(
                self.model_name,
                sess_opts=options,
                providers=["CPUExecutionProvider"],
            )
        except Exception as exc:
            raise ProviderUnavailableError(
                f"no se pudo cargar el modelo: {type(exc).__name__}"
            ) from exc
        self.model_version = actual

    def warmup(self) -> None:
        if self._session is None:
            raise ProviderUnavailableError("modelo no cargado")
        self.remove_background(_warmup_png(), refine=False)

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        if self._session is None:
            raise ProviderUnavailableError("modelo no cargado")
        from rembg import remove

        try:
            # igual que F01: solo máscara, sin post-proceso pesado;
            # el refinado de bordes pertenece a F09.
            mask = remove(
                image_png,
                session=self._session,
                only_mask=True,
                post_process_mask=False,
            )
        except MemoryError as exc:
            raise ProviderOutOfMemoryError("memoria agotada en inferencia") from exc
        except Exception as exc:
            message = str(exc).lower()
            if "out of memory" in message or "bad_alloc" in message or "allocate" in message:
                raise ProviderOutOfMemoryError(
                    "memoria agotada en inferencia (onnxruntime)"
                ) from exc
            raise ProviderError(f"fallo del proveedor local: {type(exc).__name__}") from exc

        if not isinstance(mask, bytes | bytearray):
            raise ProviderError("el proveedor local no devolvió una máscara PNG")
        return ProviderResult(
            mask_png=bytes(mask),
            model=self.model_name,
            model_version=self.model_version,
            refined=False,
        )
