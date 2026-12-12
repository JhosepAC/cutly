from fastapi import FastAPI

from app.api.health import router as health_router
from app.config import get_settings

settings = get_settings()

app = FastAPI(
    title="Cutly AI",
    version="0.1.0",
    description="Servicio interno de inferencia de Cutly. No expuesto a Internet.",
    docs_url="/docs" if settings.environment != "production" else None,
    redoc_url=None,
)

app.include_router(health_router)


@app.get("/", include_in_schema=False)
def root() -> dict[str, str]:
    return {"service": settings.service_name, "status": "ok"}
