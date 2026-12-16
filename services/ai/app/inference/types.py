"""Tipos compartidos entre API, runner y workers de inferencia."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

from app.config import Settings


@dataclass(frozen=True)
class WorkerConfig:
    """Configuración serializable que recibe cada proceso worker."""

    provider: str
    model_name: str
    model_sha256: str
    rembg_home: str
    onnx_threads: int
    log_level: str
    worker_max_jobs: int
    managed_fallback_enabled: bool = False
    managed_fallback_url: str | None = None
    managed_fallback_api_key: str | None = None
    managed_fallback_api_key_header: str = "X-Api-Key"
    managed_fallback_timeout_seconds: float = 20.0

    @classmethod
    def from_settings(cls, settings: Settings) -> WorkerConfig:
        return cls(
            provider=settings.provider,
            model_name=settings.model_name,
            model_sha256=settings.effective_model_sha256,
            rembg_home=str(settings.rembg_home),
            onnx_threads=settings.onnx_threads,
            log_level=settings.log_level,
            worker_max_jobs=settings.worker_max_jobs,
            managed_fallback_enabled=settings.managed_fallback_enabled,
            managed_fallback_url=settings.managed_fallback_url,
            managed_fallback_api_key=settings.managed_fallback_api_key,
            managed_fallback_api_key_header=settings.managed_fallback_api_key_header,
            managed_fallback_timeout_seconds=settings.managed_fallback_timeout_seconds,
        )

    @property
    def model_path(self) -> Path:
        return Path(self.rembg_home) / "models" / self.model_name / f"{self.model_name}.onnx"


@dataclass(frozen=True)
class InferenceRequest:
    image_png: bytes
    max_edge: int
    refine: bool
    model: str


@dataclass(frozen=True)
class ProviderResult:
    mask_png: bytes
    model: str
    model_version: str
    refined: bool


@dataclass(frozen=True)
class InferenceResult:
    mask_png: bytes
    model: str
    model_version: str
    refined: bool


def stable_version(namespace: str) -> str:
    """Versión hexadecimal estable (16 chars) para proveedores sin pesos locales."""
    return hashlib.sha256(namespace.encode("utf-8")).hexdigest()[:16]
