"""Endpoint interno de fondos generados por IA (F11).

Contrato síncrono: recibe JSON breve, modera el prompt, genera en un hilo con
timeout duro y devuelve PNG con cabeceras de origen/divulgación. No persiste
el prompt ni la imagen.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from typing import Any

from fastapi import APIRouter, Request, Response

from app.backgrounds.moderation import moderate_prompt
from app.backgrounds.providers import (
    BackgroundGenerationProvider,
    inspect_png,
    parse_aspect_ratio,
    parse_style,
)
from app.config import Settings
from app.errors import ApiError, ProviderError
from app.logging_config import log_event
from app.security import require_service_token

logger = logging.getLogger("cutly_ai.backgrounds")

router = APIRouter(tags=["backgrounds"])

ALLOWED_FIELDS = frozenset({"prompt", "style", "aspectRatio"})
MAX_BODY_BYTES = 4096
DEFAULT_STYLE = "photo"
DEFAULT_ASPECT_RATIO = "4:5"
_SAFE_TOKEN_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_SAFE_VERSION_RE = re.compile(r"^[a-f0-9]{8,64}$")


def _duplicate_checked_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate key")
        result[key] = value
    return result


async def _read_json_body(request: Request, limit: int = MAX_BODY_BYTES) -> dict[str, Any]:
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            declared = int(content_length)
        except ValueError as exc:
            raise ApiError(400, "INVALID_REQUEST", "Content-Length no es válido.") from exc
        if declared > limit:
            raise ApiError(400, "INVALID_REQUEST", "El cuerpo de la petición es demasiado grande.")

    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > limit:
            raise ApiError(400, "INVALID_REQUEST", "El cuerpo de la petición es demasiado grande.")
        chunks.append(chunk)

    body = b"".join(chunks)
    if not body:
        raise ApiError(400, "INVALID_REQUEST", "El cuerpo de la petición está vacío.")
    try:
        parsed = json.loads(body.decode("utf-8"), object_pairs_hook=_duplicate_checked_pairs)
    except (UnicodeDecodeError, ValueError) as exc:
        raise ApiError(400, "INVALID_REQUEST", "El JSON está mal formado.") from exc
    if not isinstance(parsed, dict):
        raise ApiError(400, "INVALID_REQUEST", "El cuerpo debe ser un objeto JSON.")
    return parsed


def _parse_request(payload: dict[str, Any]) -> tuple[str, str, str]:
    unknown = set(payload) - ALLOWED_FIELDS
    if unknown:
        raise ApiError(400, "INVALID_REQUEST", "La petición contiene campos no permitidos.")

    raw_prompt = payload.get("prompt")
    if not isinstance(raw_prompt, str):
        raise ApiError(400, "INVALID_REQUEST", 'Falta el campo obligatorio "prompt".')
    prompt = moderate_prompt(raw_prompt)

    raw_style = payload.get("style", DEFAULT_STYLE)
    style = parse_style(raw_style)
    if style is None:
        raise ApiError(
            400,
            "INVALID_REQUEST",
            '"style" debe ser photo, illustration, minimal o abstract.',
        )

    raw_aspect = payload.get("aspectRatio", DEFAULT_ASPECT_RATIO)
    aspect_ratio = parse_aspect_ratio(raw_aspect)
    if aspect_ratio is None:
        raise ApiError(
            400,
            "INVALID_REQUEST",
            '"aspectRatio" debe ser 1:1, 4:3, 3:4, 16:9, 9:16 o 4:5.',
        )

    return prompt, style, aspect_ratio


def _safe_token(value: str, fallback: str) -> str:
    return value if _SAFE_TOKEN_RE.fullmatch(value) else fallback


def _safe_version(value: str, fallback: str) -> str:
    normalized = value.strip().lower()
    return normalized if _SAFE_VERSION_RE.fullmatch(normalized) else fallback


def _provider_error(exc: ProviderError) -> ApiError:
    log_event(
        logger,
        "ai_background_provider_error",
        level=logging.WARNING,
        errorType=type(exc).__name__,
    )
    return ApiError(502, "PROVIDER_ERROR", "El proveedor de fondos no está disponible.")


@router.post("/v1/ai-backgrounds")
async def generate_ai_background(request: Request) -> Response:
    require_service_token(request)
    settings: Settings = request.app.state.settings
    provider: BackgroundGenerationProvider = request.app.state.background_provider
    request_id = str(getattr(request.state, "request_id", "") or "")
    started = time.perf_counter()

    if not settings.backgrounds_enabled:
        raise ApiError(
            403,
            "FEATURE_DISABLED",
            "La generación de fondos por IA está desactivada.",
        )

    content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
    if content_type != "application/json":
        raise ApiError(400, "INVALID_REQUEST", "El cuerpo debe ser application/json.")

    payload = await _read_json_body(request)
    prompt, style, aspect_ratio = _parse_request(payload)

    try:
        result = await asyncio.wait_for(
            asyncio.to_thread(
                provider.generate,
                prompt,
                style=style,
                aspect_ratio=aspect_ratio,
            ),
            timeout=settings.background_timeout_seconds,
        )
    except TimeoutError as exc:
        raise ApiError(
            504,
            "INFERENCE_TIMEOUT",
            "La generación superó el tiempo máximo.",
            retry_after=5,
        ) from exc
    except ProviderError as exc:
        raise _provider_error(exc) from exc
    except Exception as exc:
        log_event(
            logger,
            "ai_background_internal_error",
            level=logging.ERROR,
            errorType=type(exc).__name__,
        )
        raise ApiError(500, "INTERNAL_ERROR", "El generador de fondos falló.") from exc

    try:
        width, height = inspect_png(result.png)
    except ProviderError as exc:
        raise _provider_error(exc) from exc
    if width != result.width or height != result.height:
        raise ApiError(502, "PROVIDER_ERROR", "El proveedor devolvió dimensiones inconsistentes.")

    elapsed_ms = max(0, round((time.perf_counter() - started) * 1000))
    provider_header = _safe_token(result.provider, "unknown")
    model_header = _safe_token(result.model, "unknown")
    version_header = _safe_version(result.model_version, "00000000")
    cost = min(max(result.cost_usd, 0.0), 1.0)

    headers = {
        "Content-Type": "image/png",
        "X-Request-Id": request_id,
        "X-Cutly-AI-Origin": "generated",
        "X-Cutly-AI-Provider": provider_header,
        "X-Cutly-AI-Model": model_header,
        "X-Cutly-AI-Model-Version": version_header,
        "X-Cutly-AI-Cost-Usd": f"{cost:.4f}",
        "X-Cutly-AI-Moderated": "true",
        "X-Cutly-Generation-Ms": str(elapsed_ms),
        "X-Cutly-Output-Width": str(width),
        "X-Cutly-Output-Height": str(height),
    }

    log_event(
        logger,
        "ai_background_generated",
        request_id=request_id,
        provider=provider_header,
        model=model_header,
        style=style,
        aspectRatio=aspect_ratio,
        outputWidth=width,
        outputHeight=height,
        costUsd=cost,
        generationMs=elapsed_ms,
    )

    return Response(content=result.png, media_type="image/png", headers=headers)
