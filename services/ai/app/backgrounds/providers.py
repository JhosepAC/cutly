"""Proveedores de fondos generados por IA (F11).

- `local` (por defecto): generador determinista con PIL, sin red ni costo.
- `fake`: variante mínima para tests/desarrollo.
- `managed`: adaptador HTTP opcional para un proveedor externo con contrato PNG.
"""

from __future__ import annotations

import hashlib
import io
import math
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Final, Literal, cast

import httpx
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from app.config import Settings
from app.errors import ProviderError

BackgroundStyle = Literal["photo", "illustration", "minimal", "abstract"]
AspectRatio = Literal["1:1", "4:3", "3:4", "16:9", "9:16", "4:5"]

STYLES: Final[frozenset[str]] = frozenset({"photo", "illustration", "minimal", "abstract"})
ASPECT_RATIOS: Final[frozenset[str]] = frozenset({"1:1", "4:3", "3:4", "16:9", "9:16", "4:5"})

_DIMENSIONS: Final[dict[str, tuple[int, int]]] = {
    "1:1": (800, 800),
    "4:3": (960, 720),
    "3:4": (720, 960),
    "16:9": (1024, 576),
    "9:16": (576, 1024),
    "4:5": (800, 1000),
}

_PALETTES: Final[tuple[tuple[tuple[int, int, int], ...], ...]] = (
    ((244, 226, 206), (214, 164, 132), (117, 82, 74)),
    ((222, 234, 228), (139, 174, 157), (55, 88, 82)),
    ((226, 231, 245), (145, 166, 207), (66, 79, 128)),
    ((249, 236, 212), (227, 190, 123), (130, 101, 58)),
    ((236, 220, 232), (176, 143, 178), (84, 63, 95)),
    ((216, 238, 232), (128, 190, 183), (39, 96, 102)),
)


@dataclass(frozen=True)
class GeneratedBackground:
    png: bytes
    width: int
    height: int
    provider: str
    model: str
    model_version: str
    cost_usd: float


def stable_version(seed: str) -> str:
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:16]


def dimensions_for(aspect_ratio: str) -> tuple[int, int]:
    return _DIMENSIONS.get(aspect_ratio, _DIMENSIONS["4:5"])


def _mix(
    first: tuple[int, int, int], second: tuple[int, int, int], amount: float
) -> tuple[int, int, int]:
    clamped = max(0.0, min(1.0, amount))
    return (
        round(first[0] + (second[0] - first[0]) * clamped),
        round(first[1] + (second[1] - first[1]) * clamped),
        round(first[2] + (second[2] - first[2]) * clamped),
    )


def _seed(prompt: str, style: str) -> int:
    digest = hashlib.sha256(f"{style}:{prompt}".encode()).digest()
    return int.from_bytes(digest[:8], "big")


def _palette(seed: int, style: str) -> tuple[tuple[int, int, int], ...]:
    palette = _PALETTES[seed % len(_PALETTES)]
    if style == "minimal":
        return (palette[0], _mix(palette[0], (255, 255, 255), 0.45), palette[2])
    if style == "abstract":
        return (palette[1], palette[2], palette[0])
    if style == "illustration":
        return (palette[0], palette[1], palette[2])
    return palette


def _gradient(
    size: tuple[int, int],
    top: tuple[int, int, int],
    bottom: tuple[int, int, int],
    angle_degrees: float,
) -> Image.Image:
    """Degradado lineal continuo calculado con numpy (rápido y determinista)."""
    width, height = size
    angle = math.radians(angle_degrees)
    xs = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]
    ys = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    projection = xs * math.cos(angle) + ys * math.sin(angle)
    minimum = float(projection.min())
    maximum = float(projection.max())
    span = maximum - minimum
    t = (projection - minimum) / span if span > 0 else np.zeros_like(projection)
    t = np.clip(t, 0.0, 1.0)[..., None]
    start = np.array(top, dtype=np.float32)
    end = np.array(bottom, dtype=np.float32)
    pixels = np.clip(start + (end - start) * t, 0, 255).astype(np.uint8)
    return Image.fromarray(pixels, mode="RGB")


def _local_image(prompt: str, style: str, aspect_ratio: str) -> Image.Image:
    width, height = dimensions_for(aspect_ratio)
    seed = _seed(prompt, style)
    palette = _palette(seed, style)
    angle = 90.0 if style == "minimal" else 25.0 + (seed % 130)
    image = _gradient((width, height), palette[0], palette[1], angle)

    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    shape_count = 4 if style == "minimal" else 7
    for index in range(shape_count):
        value = seed >> (index * 9)
        cx = (value % 1000) / 1000 * width
        cy = ((value >> 10) % 1000) / 1000 * height
        radius = (0.12 + ((value >> 20) % 280) / 1000) * min(width, height)
        color = palette[(index + 1) % len(palette)]
        alpha = 42 if style == "minimal" else 60
        if index % 2 == 0:
            draw.ellipse(
                (cx - radius, cy - radius, cx + radius, cy + radius),
                fill=(*color, alpha),
            )
        else:
            draw.rounded_rectangle(
                (cx - radius, cy - radius * 0.7, cx + radius, cy + radius * 0.7),
                radius=radius * 0.35,
                fill=(*color, alpha),
            )

    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=max(8.0, min(width, height) * 0.035)))
    composited = image.convert("RGBA")
    composited.alpha_composite(overlay)

    # Viñeta suave para dar profundidad sin depender de recursos externos.
    xs = np.linspace(-1.0, 1.0, width, dtype=np.float32)[None, :]
    ys = np.linspace(-1.0, 1.0, height, dtype=np.float32)[:, None]
    radial = np.clip(np.sqrt(xs * xs + ys * ys) - 0.55, 0.0, 1.0)
    alpha_channel = np.clip(radial * 90.0, 0, 120).astype(np.uint8)
    vignette = Image.new("RGBA", (width, height), (24, 20, 18, 0))
    vignette.putalpha(Image.fromarray(alpha_channel, mode="L"))
    composited.alpha_composite(vignette)
    return composited.convert("RGB")


def png_from_image(image: Image.Image) -> bytes:
    output = io.BytesIO()
    image.save(output, format="PNG", optimize=True)
    return output.getvalue()


def inspect_png(data: bytes) -> tuple[int, int]:
    """Valida firma, formato PNG y dimensiones razonables; devuelve (ancho, alto)."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format != "PNG":
                raise ProviderError("la salida no es PNG")
            width, height = image.size
            image.verify()
    except ProviderError:
        raise
    except Exception as exc:
        raise ProviderError("la salida del proveedor no es un PNG válido") from exc
    if width < 64 or height < 64 or width > 4096 or height > 4096:
        raise ProviderError("dimensiones de salida fuera de rango")
    return width, height


class BackgroundGenerationProvider(ABC):
    """Puerto común para proveedores de fondos generados."""

    provider_name: str
    model_name: str
    model_version: str

    @abstractmethod
    def generate(
        self,
        prompt: str,
        *,
        style: str,
        aspect_ratio: str,
    ) -> GeneratedBackground:
        """Genera un PNG RGB y devuelve metadatos de origen y costo."""


class LocalBackgroundProvider(BackgroundGenerationProvider):
    """Generador determinista local (costo 0, sin red ni persistencia)."""

    def __init__(self, *, provider_name: str = "local", variant: str = "local") -> None:
        self.provider_name = provider_name
        self.model_name = f"cutly-background-{variant}-v1"
        self.model_version = stable_version(f"cutly-background:{variant}:v1")

    def generate(
        self,
        prompt: str,
        *,
        style: str,
        aspect_ratio: str,
    ) -> GeneratedBackground:
        image = _local_image(prompt, style, aspect_ratio)
        png = png_from_image(image)
        width, height = image.size
        return GeneratedBackground(
            png=png,
            width=width,
            height=height,
            provider=self.provider_name,
            model=self.model_name,
            model_version=self.model_version,
            cost_usd=0.0,
        )


class ManagedBackgroundProvider(BackgroundGenerationProvider):
    """Adaptador HTTP opcional para proveedor externo con contrato JSON→PNG."""

    def __init__(
        self,
        *,
        url: str,
        api_key: str,
        api_key_header: str = "X-Api-Key",
        timeout_seconds: float = 15.0,
        model_name: str = "managed-background",
        cost_usd: float = 0.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        if not url or not api_key:
            raise ProviderError("proveedor gestionado de fondos sin URL o API key")
        self._url = url
        self._api_key = api_key
        self._api_key_header = api_key_header
        self._timeout = timeout_seconds
        self._transport = transport
        self._cost_usd = cost_usd
        self.provider_name = "managed"
        self.model_name = model_name
        self.model_version = stable_version(f"managed-background:{model_name}")

    def generate(
        self,
        prompt: str,
        *,
        style: str,
        aspect_ratio: str,
    ) -> GeneratedBackground:
        try:
            with httpx.Client(
                timeout=self._timeout,
                transport=self._transport,
                follow_redirects=False,
            ) as client:
                response = client.post(
                    self._url,
                    headers={self._api_key_header: self._api_key},
                    json={"prompt": prompt, "style": style, "aspectRatio": aspect_ratio},
                )
        except httpx.TimeoutException as exc:
            raise ProviderError("el proveedor gestionado agotó el tiempo") from exc
        except httpx.HTTPError as exc:
            raise ProviderError(
                f"proveedor gestionado no disponible: {type(exc).__name__}"
            ) from exc

        if response.status_code != 200:
            raise ProviderError(f"proveedor gestionado devolvió HTTP {response.status_code}")
        content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
        if content_type and content_type != "image/png":
            raise ProviderError("el proveedor gestionado no devolvió image/png")
        png = response.content
        width, height = inspect_png(png)
        return GeneratedBackground(
            png=png,
            width=width,
            height=height,
            provider=self.provider_name,
            model=self.model_name,
            model_version=self.model_version,
            cost_usd=self._cost_usd,
        )


def create_background_provider(settings: Settings) -> BackgroundGenerationProvider:
    if settings.background_provider == "local":
        return LocalBackgroundProvider()
    if settings.background_provider == "fake":
        return LocalBackgroundProvider(provider_name="fake", variant="fake")
    if settings.background_provider == "managed":
        if not settings.background_provider_url or not settings.background_provider_api_key:
            raise ProviderError("background_provider=managed requiere URL y API key")
        return ManagedBackgroundProvider(
            url=settings.background_provider_url,
            api_key=settings.background_provider_api_key,
            api_key_header=settings.background_provider_api_key_header,
            timeout_seconds=settings.background_timeout_seconds,
            model_name=settings.background_model_name,
            cost_usd=settings.background_cost_per_image_usd,
        )
    raise ProviderError(f"proveedor de fondos no soportado: {settings.background_provider}")


def parse_style(value: object) -> BackgroundStyle | None:
    if isinstance(value, str) and value in STYLES:
        return cast(BackgroundStyle, value)
    return None


def parse_aspect_ratio(value: object) -> AspectRatio | None:
    if isinstance(value, str) and value in ASPECT_RATIOS:
        return cast(AspectRatio, value)
    return None
