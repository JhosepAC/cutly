"""Endpoint principal: eliminación de fondos en memoria (F08)."""

from __future__ import annotations

import asyncio
import logging
import re
import time

from fastapi import APIRouter, Request, Response
from starlette.datastructures import FormData, UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import Settings
from app.errors import (
    ApiError,
    ConcurrencyLimitError,
    InferenceTimeoutError,
    OutOfMemoryInferenceError,
    ProviderError,
    ProviderUnavailableError,
    WorkerCrashedError,
)
from app.image_processing import ALLOWED_CONTENT_TYPES, combine_mask, prepare_image
from app.inference.runner import InferenceRunner
from app.inference.types import InferenceRequest
from app.logging_config import log_event
from app.metrics import Metrics
from app.security import require_service_token

logger = logging.getLogger("cutly_ai.inference")

router = APIRouter(tags=["inference"])

ALLOWED_FIELDS = frozenset({"image", "max_edge", "refine", "model"})
REFINE_VALUES = frozenset({"auto", "on", "off"})
APPROVED_MODELS = frozenset({"isnet-general-use", "u2net"})
MAX_EDGE_LIMIT = 2048
MIN_EDGE = 512
MAX_MULTIPART_PARTS = 12

_MODEL_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_VERSION_RE = re.compile(r"^[a-f0-9]{8,64}$")
_INTEGER_RE = re.compile(r"^\d{1,4}$")
_BOUNDARY_RE = re.compile(
    r'^multipart/form-data\s*;\s*boundary=(?:"([^"]+)"|([^;\s]+))',
    re.IGNORECASE,
)
_BOUNDARY_TOKEN_RE = re.compile(r"^[0-9A-Za-z'()+_,\-./:=? ]{1,70}$")


def _extract_boundary(content_type: str) -> str | None:
    match = _BOUNDARY_RE.match(content_type)
    if match is None:
        return None
    boundary = match.group(1) or match.group(2) or ""
    if not boundary or _BOUNDARY_TOKEN_RE.fullmatch(boundary) is None or boundary.endswith(" "):
        return None
    return boundary


def _count_multipart_delimiters(body: bytes, boundary: str) -> int:
    delimiter = b"--" + boundary.encode("latin-1")
    count = 0
    start = 0
    while True:
        found = body.find(delimiter, start)
        if found == -1:
            break
        at_line_start = found == 0 or (found >= 2 and body[found - 2 : found] == b"\r\n")
        if at_line_start:
            count += 1
            if count > MAX_MULTIPART_PARTS:
                return count
        start = found + len(delimiter)
    return count


async def _read_bounded_body(request: Request, limit: int, max_bytes: int) -> bytes:
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            declared = int(content_length)
        except ValueError as exc:
            raise ApiError(400, "INVALID_REQUEST", "Content-Length no es válido.") from exc
        if declared > limit:
            raise _too_large_error(max_bytes)

    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > limit:
            raise _too_large_error(max_bytes)
        chunks.append(chunk)
    return b"".join(chunks)


def _too_large_error(max_bytes: int) -> ApiError:
    return ApiError(
        413,
        "FILE_TOO_LARGE",
        "La imagen supera el límite de 6 MiB.",
        extra={"maxBytes": max_bytes},
    )


def _parse_form(
    form: FormData,
    settings: Settings,
) -> tuple[UploadFile, int, bool, str]:
    seen: set[str] = set()
    values: dict[str, str | UploadFile] = {}
    for key, value in form.multi_items():
        if key not in ALLOWED_FIELDS:
            raise ApiError(
                400,
                "INVALID_REQUEST",
                "La petición contiene campos no permitidos.",
            )
        if key in seen:
            raise ApiError(400, "INVALID_REQUEST", "Hay campos duplicados en la petición.")
        seen.add(key)
        values[key] = value

    image = values.get("image")
    if not isinstance(image, UploadFile):
        raise ApiError(
            400,
            "INVALID_REQUEST",
            'Falta el campo obligatorio "image" o no es un archivo.',
        )

    max_edge = settings.max_edge
    max_edge_raw = values.get("max_edge")
    if max_edge_raw is not None:
        if not isinstance(max_edge_raw, str) or not _INTEGER_RE.fullmatch(max_edge_raw):
            raise _invalid_max_edge_error(settings)
        max_edge = int(max_edge_raw)
        if max_edge < MIN_EDGE or max_edge > min(MAX_EDGE_LIMIT, settings.max_edge):
            raise _invalid_max_edge_error(settings)

    refine_raw = values.get("refine", "auto")
    if not isinstance(refine_raw, str) or refine_raw not in REFINE_VALUES:
        raise ApiError(400, "INVALID_REQUEST", '"refine" debe ser auto, on u off.')
    refine_effective = refine_raw != "off"

    model_raw = values.get("model", settings.model_name)
    if not isinstance(model_raw, str) or model_raw not in APPROVED_MODELS:
        raise ApiError(400, "INVALID_REQUEST", "El modelo solicitado no está aprobado.")
    if model_raw != settings.model_name:
        raise ApiError(
            400,
            "INVALID_REQUEST",
            "El modelo solicitado no está habilitado en esta instancia.",
        )

    return image, max_edge, refine_effective, model_raw


def _invalid_max_edge_error(settings: Settings) -> ApiError:
    upper = min(MAX_EDGE_LIMIT, settings.max_edge)
    return ApiError(
        400,
        "INVALID_REQUEST",
        f'"max_edge" debe ser un entero entre {MIN_EDGE} y {upper}.',
    )


def _safe_model(value: str, fallback: str) -> str:
    return value if _MODEL_RE.fullmatch(value) else fallback


def _safe_version(value: str, fallback: str) -> str:
    normalized = value.strip().lower()
    return normalized if _VERSION_RE.fullmatch(normalized) else fallback


def _problem_from_runner_error(exc: Exception) -> ApiError:
    if isinstance(exc, (ProviderUnavailableError, WorkerCrashedError)):
        return ApiError(
            503,
            "MODEL_UNAVAILABLE",
            "El modelo no está disponible.",
            retry_after=5,
        )
    if isinstance(exc, (ConcurrencyLimitError, OutOfMemoryInferenceError)):
        return ApiError(
            503,
            "RESOURCE_EXHAUSTED",
            "El servicio de IA está saturado.",
            retry_after=5 if isinstance(exc, OutOfMemoryInferenceError) else 2,
        )
    if isinstance(exc, InferenceTimeoutError):
        return ApiError(
            504,
            "INFERENCE_TIMEOUT",
            "La inferencia superó el tiempo máximo.",
        )
    return ApiError(500, "INTERNAL_ERROR", "El motor de inferencia falló.")


@router.post("/v1/remove-background")
async def remove_background(request: Request) -> Response:
    require_service_token(request)
    settings: Settings = request.app.state.settings
    runner: InferenceRunner = request.app.state.runner
    metrics: Metrics = request.app.state.metrics
    request_id = str(getattr(request.state, "request_id", "") or "")
    started = time.perf_counter()

    content_type = request.headers.get("content-type", "")
    if not content_type.lower().startswith("multipart/form-data"):
        raise ApiError(400, "INVALID_REQUEST", "El cuerpo debe ser multipart/form-data.")
    boundary = _extract_boundary(content_type)
    if boundary is None:
        raise ApiError(400, "INVALID_REQUEST", "El cuerpo debe ser multipart/form-data.")

    body = await _read_bounded_body(
        request,
        settings.max_body_bytes,
        settings.max_upload_bytes,
    )
    if not body:
        raise ApiError(400, "INVALID_REQUEST", "El cuerpo de la petición está vacío.")
    if _count_multipart_delimiters(body, boundary) > MAX_MULTIPART_PARTS:
        raise ApiError(400, "INVALID_REQUEST", "El multipart contiene demasiadas partes.")
    # Reinyectamos el cuerpo ya acotado para que Starlette lo parsee como form.
    request._body = body

    try:
        try:
            form = await request.form(
                max_files=1,
                max_fields=4,
                max_part_size=8 * 1024,
            )
        except StarletteHTTPException as exc:
            raise ApiError(400, "INVALID_REQUEST", "El multipart está mal formado.") from exc
        except Exception as exc:
            raise ApiError(400, "INVALID_REQUEST", "El multipart está mal formado.") from exc

        image, max_edge, refine, model = _parse_form(form, settings)

        declared_type = (image.content_type or "").split(";")[0].strip().lower()
        if declared_type and declared_type not in ALLOWED_CONTENT_TYPES:
            raise ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Usa JPEG, PNG o WebP.")

        data = await image.read()
    finally:
        await request.close()

    if len(data) > settings.max_upload_bytes:
        raise _too_large_error(settings.max_upload_bytes)
    if not data:
        raise ApiError(
            422,
            "IMAGE_DECODE_FAILED",
            "El archivo está vacío o no es una imagen válida.",
        )

    prepared = await asyncio.to_thread(
        prepare_image,
        data,
        settings,
        max_edge=max_edge,
    )
    try:
        inference_started = time.perf_counter()
        try:
            result = await runner.infer(
                InferenceRequest(
                    image_png=prepared.provider_png,
                    max_edge=max_edge,
                    refine=refine,
                    model=model,
                )
            )
        except (
            ProviderUnavailableError,
            WorkerCrashedError,
            ConcurrencyLimitError,
            OutOfMemoryInferenceError,
            InferenceTimeoutError,
            ProviderError,
        ) as exc:
            metrics.record_inference(time.perf_counter() - inference_started)
            raise _problem_from_runner_error(exc) from exc
        inference_elapsed = time.perf_counter() - inference_started
        metrics.record_inference(inference_elapsed)
        inference_ms = max(0, round(inference_elapsed * 1000))

        png, refined = await asyncio.to_thread(
            combine_mask,
            prepared,
            result.mask_png,
            refine=refine,
            settings=settings,
        )
    finally:
        prepared.rgb.close()

    model_header = _safe_model(result.model, settings.model_name)
    version_header = _safe_version(
        result.model_version,
        settings.effective_model_sha256,
    )
    headers = {
        "Content-Type": "image/png",
        "X-Request-Id": request_id,
        "X-Cutly-Model": model_header,
        "X-Cutly-Model-Version": version_header,
        "X-Cutly-Inference-Ms": str(inference_ms),
        "X-Cutly-Input-Width": str(prepared.input_width),
        "X-Cutly-Input-Height": str(prepared.input_height),
        "X-Cutly-Output-Width": str(prepared.output_width),
        "X-Cutly-Output-Height": str(prepared.output_height),
        "X-Cutly-Refined": "true" if refined else "false",
    }

    log_event(
        logger,
        "inference_completed",
        request_id=request_id,
        model=model_header,
        modelVersion=version_header,
        inputWidth=prepared.input_width,
        inputHeight=prepared.input_height,
        outputWidth=prepared.output_width,
        outputHeight=prepared.output_height,
        inferenceMs=inference_ms,
        refined=refined,
        durationMs=max(0, round((time.perf_counter() - started) * 1000)),
    )

    return Response(content=png, media_type="image/png", headers=headers)
