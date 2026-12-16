"""Fallback gestionado opcional (off por defecto) detrás de feature flag."""

from __future__ import annotations

import io
import logging

import httpx
from PIL import Image

from app.errors import ProviderError
from app.inference.types import ProviderResult, WorkerConfig, stable_version
from app.logging_config import log_event
from app.providers.base import BackgroundRemovalProvider

logger = logging.getLogger("cutly_ai.providers.managed")


class ManagedHttpProvider(BackgroundRemovalProvider):
    """Cliente HTTP genérico para un proveedor gestionado con contrato PNG."""

    def __init__(
        self,
        config: WorkerConfig,
        *,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        if not config.managed_fallback_url or not config.managed_fallback_api_key:
            raise ProviderError("fallback gestionado sin URL o API key")
        self._url = config.managed_fallback_url
        self._api_key = config.managed_fallback_api_key
        self._api_key_header = config.managed_fallback_api_key_header
        self._timeout = config.managed_fallback_timeout_seconds
        self._transport = transport
        self.model_name = "managed-http"
        self.model_version = stable_version("managed-http:v1")

    def load(self) -> None:
        # No hay modelo local que cargar; el consentimiento/DPA/flag habilitan
        # el envío de imágenes a este proveedor.
        return None

    def warmup(self) -> None:
        return None

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        try:
            with httpx.Client(
                timeout=self._timeout,
                transport=self._transport,
                follow_redirects=False,
            ) as client:
                response = client.post(
                    self._url,
                    headers={self._api_key_header: self._api_key},
                    files={"image": ("image.png", image_png, "image/png")},
                )
        except httpx.HTTPError as exc:
            raise ProviderError(f"fallback gestionado no disponible: {type(exc).__name__}") from exc

        if response.status_code != 200:
            raise ProviderError(f"fallback gestionado devolvió HTTP {response.status_code}")
        content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
        if content_type and content_type != "image/png":
            raise ProviderError("fallback gestionado no devolvió image/png")
        try:
            with Image.open(io.BytesIO(response.content)) as image:
                if image.format != "PNG":
                    raise ProviderError("fallback gestionado no devolvió PNG")
                rgba = image.convert("RGBA")
                alpha = rgba.getchannel("A")
                output = io.BytesIO()
                alpha.save(output, format="PNG")
        except ProviderError:
            raise
        except Exception as exc:
            raise ProviderError("salida del fallback gestionado inválida") from exc
        return ProviderResult(
            mask_png=output.getvalue(),
            model=self.model_name,
            model_version=self.model_version,
            refined=False,
        )


class FallbackProvider(BackgroundRemovalProvider):
    """Usa el primario local y solo intenta el gestionado si falla."""

    def __init__(
        self,
        primary: BackgroundRemovalProvider,
        fallback: BackgroundRemovalProvider,
    ) -> None:
        self._primary = primary
        self._fallback = fallback
        self.model_name = primary.model_name
        self.model_version = primary.model_version

    def load(self) -> None:
        self._primary.load()
        self._fallback.load()
        self.model_version = self._primary.model_version

    def warmup(self) -> None:
        self._primary.warmup()

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        try:
            return self._primary.remove_background(image_png, refine=refine)
        except Exception as exc:
            log_event(
                logger,
                "managed_fallback_attempt",
                level=logging.WARNING,
                errorType=type(exc).__name__,
            )
            try:
                return self._fallback.remove_background(image_png, refine=refine)
            except Exception as fallback_exc:
                log_event(
                    logger,
                    "managed_fallback_failed",
                    level=logging.ERROR,
                    errorType=type(fallback_exc).__name__,
                )
                raise exc from fallback_exc
