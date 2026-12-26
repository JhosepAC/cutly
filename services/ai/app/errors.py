"""Errores estables del servicio de IA en formato `application/problem+json`."""

from __future__ import annotations

from typing import Any

PROBLEM_TITLES: dict[str, str] = {
    "INVALID_REQUEST": "Petición inválida",
    "UNAUTHORIZED": "No autorizado",
    "FILE_TOO_LARGE": "El archivo es demasiado grande",
    "UNSUPPORTED_MEDIA_TYPE": "Formato no soportado",
    "IMAGE_DECODE_FAILED": "No pudimos leer la imagen",
    "IMAGE_DIMENSIONS": "Dimensiones no válidas",
    "INVALID_OUTPUT": "Resultado de inferencia inválido",
    "MODEL_UNAVAILABLE": "Servicio de IA no disponible",
    "RESOURCE_EXHAUSTED": "Servicio de IA saturado",
    "INFERENCE_TIMEOUT": "La inferencia tardó demasiado",
    "FEATURE_DISABLED": "Función no disponible",
    "PROMPT_REJECTED": "El prompt no cumple las normas",
    "PROVIDER_ERROR": "El proveedor de IA falló",
    "INTERNAL_ERROR": "Error interno",
}

PROBLEM_SLUGS: dict[str, str] = {
    "INVALID_REQUEST": "invalid-request",
    "UNAUTHORIZED": "unauthorized",
    "FILE_TOO_LARGE": "file-too-large",
    "UNSUPPORTED_MEDIA_TYPE": "unsupported-media-type",
    "IMAGE_DECODE_FAILED": "image-decode-failed",
    "IMAGE_DIMENSIONS": "image-dimensions",
    "INVALID_OUTPUT": "invalid-output",
    "MODEL_UNAVAILABLE": "model-unavailable",
    "RESOURCE_EXHAUSTED": "resource-exhausted",
    "INFERENCE_TIMEOUT": "inference-timeout",
    "FEATURE_DISABLED": "feature-disabled",
    "PROMPT_REJECTED": "prompt-rejected",
    "PROVIDER_ERROR": "provider-error",
    "INTERNAL_ERROR": "internal-error",
}


def problem_payload(
    *,
    status: int,
    code: str,
    detail: str,
    request_id: str,
    retry_after: int | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "type": f"https://cutly.app/problems/{PROBLEM_SLUGS.get(code, 'unknown')}",
        "title": PROBLEM_TITLES.get(code, "Error"),
        "status": status,
        "detail": detail,
        "code": code,
        "requestId": request_id,
    }
    if retry_after is not None:
        payload["retryAfter"] = retry_after
    if extra:
        payload.update(extra)
    return payload


class ApiError(Exception):
    """Error de API que se traduce a `problem+json` sin filtrar detalles internos."""

    def __init__(
        self,
        status: int,
        code: str,
        detail: str,
        *,
        retry_after: int | None = None,
        extra: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status = status
        self.code = code
        self.detail = detail
        self.retry_after = retry_after
        self.extra = extra
        self.headers = headers or {}


class ProviderError(Exception):
    """Fallo del proveedor de inferencia (no se expone al cliente)."""


class ProviderUnavailableError(ProviderError):
    """El modelo no está cargado o no pudo cargarse."""


class ProviderOutOfMemoryError(ProviderError):
    """El proveedor agotó la memoria disponible."""


class InferenceTimeoutError(Exception):
    """La inferencia superó el timeout duro."""


class ConcurrencyLimitError(Exception):
    """No hay slots de inferencia libres."""


class OutOfMemoryInferenceError(Exception):
    """El worker agotó memoria durante la inferencia."""


class WorkerCrashedError(Exception):
    """El proceso worker terminó de forma inesperada."""
