from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# `.env` compartido en la raíz del monorepo; el `.env` local del servicio, si
# existe, se carga después y tiene prioridad. En Docker no hay raíz de monorepo,
# así que se usa la raíz del contenedor y el archivo simplemente no existe.
_parents = Path(__file__).resolve().parents
_ROOT_ENV_FILE = (_parents[3] if len(_parents) > 3 else _parents[-1]) / ".env"

# Hashes SHA-256 de los pesos aprobados en F01 (rembg 2.0.88). El adaptador local
# verifica siempre el hash antes de cargar el modelo.
KNOWN_MODEL_SHA256: dict[str, str] = {
    "isnet-general-use": "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
    "u2net": "8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491",
}


class Settings(BaseSettings):
    """Configuración del servicio de IA, validada al arrancar."""

    model_config = SettingsConfigDict(
        env_prefix="CUTLY_AI_",
        env_file=(_ROOT_ENV_FILE, ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    service_name: str = "cutly-ai"
    environment: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    service_token: str | None = Field(default=None, min_length=16)

    # Proveedor de inferencia. `fake` solo se admite fuera de producción para
    # desarrollo local/tests; el camino real es `local` (rembg + ONNX Runtime).
    provider: Literal["local", "fake"] = "local"

    model_name: Literal["isnet-general-use", "u2net"] = "isnet-general-use"
    model_sha256: str | None = None
    rembg_home: Path = Field(default_factory=lambda: Path.home() / ".rembg")
    onnx_threads: int = Field(default=2, ge=1, le=64)

    # Límites de entrada/salida (ver docs/architecture/IMAGE_PROCESSING.md).
    max_upload_bytes: int = Field(default=6 * 1024 * 1024, ge=64 * 1024)
    max_input_pixels: int = Field(default=20_000_000, ge=64 * 64)
    min_dimension: int = Field(default=64, ge=1)
    max_edge: int = Field(default=2048, ge=512, le=2048)

    # Semáforo, cola de admisión, timeout y gestión de workers.
    concurrency_slots: int = Field(default=1, ge=1, le=8)
    # Cola acotada entre la llegada de la petición y el semáforo. `0` en
    # cualquiera de los dos límites desactiva la cola y rechaza al instante.
    queue_max_wait_seconds: float = Field(default=2.0, ge=0.0, le=30.0)
    queue_max_size: int = Field(default=8, ge=0, le=128)
    inference_timeout_seconds: float = Field(default=60.0, gt=0, le=300)
    startup_timeout_seconds: float = Field(default=120.0, gt=0, le=600)
    worker_retry_seconds: float = Field(default=5.0, ge=0.1, le=120)
    worker_max_jobs: int = Field(default=500, ge=1)

    # Sanity check de la máscara (fracción de píxeles con alpha >= 128).
    mask_min_coverage: float = Field(default=0.005, ge=0.0, lt=0.5)
    mask_max_coverage: float = Field(default=0.99, gt=0.5, le=1.0)
    # Sanity del refinado F09: componente significativa y límite de fragmentos.
    mask_min_significant_fraction: float = Field(default=0.0005, gt=0.0, lt=1.0)
    mask_max_components: int = Field(default=128, ge=1, le=1024)

    # CORS restringido: lista separada por comas de orígenes exactos. Vacío por
    # defecto (el BFF llama servidor-a-servidor).
    cors_origins: str = ""

    # Fondos generados por IA (F11). El endpoint interno está protegido por
    # token; el flag público vive en el BFF (FEATURE_AI_BACKGROUNDS).
    backgrounds_enabled: bool = True
    background_provider: Literal["local", "fake", "managed"] = "local"
    background_model_name: str = "cutly-background-managed-v1"
    background_provider_url: str | None = None
    background_provider_api_key: str | None = None
    background_provider_api_key_header: str = "X-Api-Key"
    background_timeout_seconds: float = Field(default=15.0, gt=0, le=60)
    background_cost_per_image_usd: float = Field(default=0.005, ge=0, le=0.02)

    # Fallback gestionado opcional (F01 lo recomienda apagado por defecto).
    managed_fallback_enabled: bool = False
    managed_fallback_url: str | None = None
    managed_fallback_api_key: str | None = None
    managed_fallback_api_key_header: str = "X-Api-Key"
    managed_fallback_timeout_seconds: float = Field(default=20.0, gt=0, le=60)

    @field_validator("model_sha256")
    @classmethod
    def _validate_model_sha256(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().lower()
        if len(normalized) != 64 or any(c not in "0123456789abcdef" for c in normalized):
            raise ValueError("model_sha256 debe ser un SHA-256 hexadecimal de 64 caracteres")
        return normalized

    @field_validator("cors_origins")
    @classmethod
    def _validate_cors_origins(cls, value: str) -> str:
        if "*" in value:
            raise ValueError("cors_origins no admite el comodín '*'")
        return value

    @model_validator(mode="after")
    def _validate_combinations(self) -> "Settings":
        if self.managed_fallback_enabled and (
            not self.managed_fallback_url or not self.managed_fallback_api_key
        ):
            raise ValueError(
                "managed_fallback_enabled requiere managed_fallback_url y managed_fallback_api_key"
            )
        if self.background_provider == "managed" and (
            not self.background_provider_url or not self.background_provider_api_key
        ):
            raise ValueError(
                "background_provider=managed requiere background_provider_url "
                "y background_provider_api_key"
            )
        if self.environment == "production":
            if self.provider == "fake":
                raise ValueError("provider=fake no está permitido en producción")
            if self.background_provider == "fake":
                raise ValueError("background_provider=fake no está permitido en producción")
            if not self.service_token or len(self.service_token) < 32:
                raise ValueError(
                    "CUTLY_AI_SERVICE_TOKEN es obligatorio en producción (mínimo 32 caracteres)"
                )
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def model_file(self) -> Path:
        return self.rembg_home / "models" / self.model_name / f"{self.model_name}.onnx"

    @property
    def effective_model_sha256(self) -> str:
        return self.model_sha256 or KNOWN_MODEL_SHA256[self.model_name]

    @property
    def max_body_bytes(self) -> int:
        # Margen para las cabeceras multipart; el archivo en sí se limita a
        # `max_upload_bytes` en la ruta.
        return self.max_upload_bytes + 64 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
