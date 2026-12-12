from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# `.env` compartido en la raíz del monorepo; el `.env` local del servicio, si
# existe, se carga después y tiene prioridad. En Docker no hay raíz de monorepo,
# así que se usa la raíz del contenedor y el archivo simplemente no existe.
_parents = Path(__file__).resolve().parents
_ROOT_ENV_FILE = (_parents[3] if len(_parents) > 3 else _parents[-1]) / ".env"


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
    model_name: str = "isnet-general-use"


@lru_cache
def get_settings() -> Settings:
    return Settings()
