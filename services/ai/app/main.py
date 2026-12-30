"""Aplicación FastAPI del servicio interno de IA (F08)."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.formparsers import MultiPartParser

from app.api.backgrounds import router as backgrounds_router
from app.api.health import router as health_router
from app.api.inference import router as inference_router
from app.backgrounds.providers import (
    BackgroundGenerationProvider,
    create_background_provider,
)
from app.config import Settings, get_settings
from app.errors import ApiError, problem_payload
from app.inference.runner import InferenceRunner, InlineRunner, ProcessInferenceRunner
from app.inference.types import WorkerConfig
from app.logging_config import configure_logging, log_event
from app.metrics import Metrics
from app.middleware import RequestContextMiddleware
from app.providers.base import BackgroundRemovalProvider

logger = logging.getLogger("cutly_ai.app")


def _problem_response(
    request: Request,
    *,
    status: int,
    code: str,
    detail: str,
    retry_after: int | None = None,
    extra: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    request_id = str(getattr(request.state, "request_id", "") or "")
    request.state.problem_code = code
    payload = problem_payload(
        status=status,
        code=code,
        detail=detail,
        request_id=request_id,
        retry_after=retry_after,
        extra=extra,
    )
    response_headers: dict[str, str] = {}
    if headers:
        response_headers.update(headers)
    if retry_after is not None:
        response_headers["Retry-After"] = str(retry_after)
    if request_id:
        response_headers["X-Request-Id"] = request_id
    return JSONResponse(
        status_code=status,
        content=payload,
        media_type="application/problem+json",
        headers=response_headers,
    )


def _build_lifespan(settings: Settings) -> Any:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        configure_logging(settings.log_level)
        runner: InferenceRunner = app.state.runner
        try:
            await runner.start()
        except Exception as exc:
            log_event(
                logger,
                "runner_start_failed",
                level=logging.ERROR,
                errorType=type(exc).__name__,
            )
        log_event(
            logger,
            "startup_complete",
            ready=bool(runner.ready),
            model=runner.model_name,
            capacity=runner.capacity,
            environment=settings.environment,
        )
        try:
            yield
        finally:
            try:
                await runner.stop()
            except Exception as exc:
                log_event(
                    logger,
                    "runner_stop_failed",
                    level=logging.ERROR,
                    errorType=type(exc).__name__,
                )
            log_event(logger, "shutdown_complete")

    return lifespan


def create_app(
    settings: Settings | None = None,
    *,
    provider: BackgroundRemovalProvider | None = None,
    runner: InferenceRunner | None = None,
    background_provider: BackgroundGenerationProvider | None = None,
) -> FastAPI:
    """Construye la aplicación con dependencias inyectables para tests."""
    resolved_settings = settings or get_settings()
    # Los uploads deben permanecer en memoria (nunca en disco): el límite de
    # spool de Starlette cubre el cuerpo completo permitido, con un mínimo de
    # 1 MiB para no bajar el comportamiento por defecto.
    MultiPartParser.spool_max_size = max(1_048_576, resolved_settings.max_body_bytes)
    metrics = Metrics()
    resolved_runner: InferenceRunner
    if runner is not None:
        resolved_runner = runner
    elif provider is not None:
        resolved_runner = InlineRunner(provider, settings=resolved_settings, metrics=metrics)
    else:
        resolved_runner = ProcessInferenceRunner(
            WorkerConfig.from_settings(resolved_settings),
            settings=resolved_settings,
            metrics=metrics,
        )
    resolved_backgrounds = background_provider or create_background_provider(resolved_settings)

    app = FastAPI(
        title="Cutly AI",
        version="0.1.0",
        description="Servicio interno de inferencia de Cutly. No expuesto a Internet.",
        docs_url="/docs" if resolved_settings.environment != "production" else None,
        redoc_url=None,
        lifespan=_build_lifespan(resolved_settings),
    )
    app.state.settings = resolved_settings
    app.state.metrics = metrics
    app.state.runner = resolved_runner
    app.state.background_provider = resolved_backgrounds

    cors_origins = resolved_settings.cors_origin_list
    if cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=cors_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST"],
            allow_headers=["Authorization", "Content-Type", "X-Request-Id"],
            expose_headers=[
                "X-Request-Id",
                "X-Cutly-Model",
                "X-Cutly-Model-Version",
                "X-Cutly-Inference-Ms",
                "X-Cutly-Input-Width",
                "X-Cutly-Input-Height",
                "X-Cutly-Output-Width",
                "X-Cutly-Output-Height",
                "X-Cutly-Refined",
                "X-Cutly-AI-Origin",
                "X-Cutly-AI-Provider",
                "X-Cutly-AI-Model",
                "X-Cutly-AI-Model-Version",
                "X-Cutly-AI-Cost-Usd",
                "X-Cutly-AI-Moderated",
                "X-Cutly-Generation-Ms",
            ],
        )
    # Debe ser el middleware más externo para inyectar X-Request-Id en todas
    # las respuestas (incluidas las de CORS y errores).
    app.add_middleware(RequestContextMiddleware)

    @app.exception_handler(ApiError)
    async def _handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
        return _problem_response(
            request,
            status=exc.status,
            code=exc.code,
            detail=exc.detail,
            retry_after=exc.retry_after,
            extra=exc.extra,
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def _handle_validation_error(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        del exc
        return _problem_response(
            request,
            status=400,
            code="INVALID_REQUEST",
            detail="La petición no es válida.",
        )

    @app.exception_handler(StarletteHTTPException)
    async def _handle_http_exception(
        request: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        status = exc.status_code
        if status == 400:
            code, detail = "INVALID_REQUEST", "La petición no es válida."
        elif status == 401:
            code, detail = "UNAUTHORIZED", "Token de servicio ausente o inválido."
        elif status == 404:
            code, detail = "INVALID_REQUEST", "Recurso no encontrado."
        elif status == 405:
            code, detail = "INVALID_REQUEST", "Método no permitido."
        else:
            code, detail = "INTERNAL_ERROR", "Error interno del servicio de IA."
            status = 500 if status >= 500 else status
        headers: dict[str, str] = {}
        if status == 401:
            headers["WWW-Authenticate"] = "Bearer"
        return _problem_response(
            request,
            status=status,
            code=code,
            detail=detail,
            headers=headers,
        )

    app.include_router(health_router)
    app.include_router(inference_router)
    app.include_router(backgrounds_router)

    @app.get("/", include_in_schema=False)
    def root() -> dict[str, str]:
        return {"service": resolved_settings.service_name, "status": "ok"}

    return app


app = create_app()
