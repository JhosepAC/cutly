"""Fábrica de proveedores ejecutada dentro del proceso worker."""

from __future__ import annotations

from app.errors import ProviderUnavailableError
from app.inference.types import WorkerConfig
from app.providers.base import BackgroundRemovalProvider


def create_provider(config: WorkerConfig) -> BackgroundRemovalProvider:
    if config.provider == "local":
        from app.providers.local import LocalRembgProvider

        primary: BackgroundRemovalProvider = LocalRembgProvider(config)
        if config.managed_fallback_enabled:
            from app.providers.managed import FallbackProvider, ManagedHttpProvider

            return FallbackProvider(primary, ManagedHttpProvider(config))
        return primary
    if config.provider == "fake":
        from app.providers.fake import FakeProvider

        return FakeProvider(config)
    raise ProviderUnavailableError(f"proveedor no soportado: {config.provider}")
