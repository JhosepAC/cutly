from fastapi import APIRouter

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict[str, str]:
    """Liveness probe para Fly.io y Docker."""
    return {"status": "ok", "service": "cutly-ai"}


@router.get("/ready")
def ready() -> dict[str, object]:
    """Readiness probe. La carga real del modelo llega en F08."""
    return {"status": "ok", "checks": {"api": "ok", "model": "pending"}}
