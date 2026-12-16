"""Endpoints operativos: liveness, readiness y métricas Prometheus."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response

from app.metrics import Metrics, process_rss_bytes
from app.security import require_service_token

router = APIRouter(tags=["ops"])


@router.get("/health")
def health() -> dict[str, str]:
    """Liveness probe para Fly.io y Docker. No comprueba el modelo."""
    return {"status": "ok", "service": "cutly-ai"}


@router.get("/ready")
def ready(request: Request, response: Response) -> dict[str, object]:
    """Readiness real: modelo cargado y al menos un slot libre."""
    runner = request.app.state.runner
    settings = request.app.state.settings
    runner_ready = bool(runner.ready)
    has_capacity = bool(runner_ready and runner.in_flight < runner.capacity)
    status_value = "ok" if has_capacity else "degraded"
    if not has_capacity:
        response.status_code = 503

    body: dict[str, object] = {
        "status": status_value,
        "model": runner.model_name or settings.model_name,
        "capacity": {
            "slots": int(runner.capacity),
            "inFlight": int(runner.in_flight),
        },
        "checks": {
            "api": "ok",
            "model": "ok" if runner_ready else "unavailable",
        },
    }
    version = runner.model_version
    if version:
        body["modelVersion"] = version
    return body


@router.get("/metrics")
def metrics(
    request: Request,
    _: None = Depends(require_service_token),
) -> Response:
    """Métricas Prometheus; requiere token y no incluye imagen ni usuario."""
    metrics_obj: Metrics = request.app.state.metrics
    runner = request.app.state.runner
    content = metrics_obj.render(runner=runner, process_rss_bytes=process_rss_bytes())
    return Response(
        content=content,
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )
