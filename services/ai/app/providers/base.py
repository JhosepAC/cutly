"""Puerto de proveedores de eliminación de fondos."""

from __future__ import annotations

from abc import ABC, abstractmethod

from app.inference.types import ProviderResult


class BackgroundRemovalProvider(ABC):
    """Contrato común para proveedores locales y gestionados."""

    model_name: str
    model_version: str

    @abstractmethod
    def load(self) -> None:
        """Carga el modelo y fija su versión. Debe fallar si no está disponible."""

    @abstractmethod
    def warmup(self) -> None:
        """Ejecuta una inferencia mínima para validar el modelo al arrancar."""

    @abstractmethod
    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        """Devuelve una máscara alpha grayscale PNG del mismo tamaño que la entrada."""
