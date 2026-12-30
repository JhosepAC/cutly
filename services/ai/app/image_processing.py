"""Validación, normalización y composición de imágenes en memoria (F08)."""

from __future__ import annotations

import io
import logging
import warnings
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

from app.alpha_refinement import (
    DEFAULT_REFINEMENT,
    RefinementParams,
    refine_mask,
    sanity_check_mask,
)
from app.config import Settings
from app.errors import ApiError
from app.logging_config import log_event

logger = logging.getLogger("cutly_ai.image_processing")

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"
SUPPORTED_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
ALLOWED_CONTENT_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})
NEUTRAL_BACKGROUND = (128, 128, 128)


@dataclass
class PreparedImage:
    """Imagen RGB normalizada que se envía al proveedor y se recompone al final."""

    rgb: Image.Image
    provider_png: bytes
    input_width: int
    input_height: int
    output_width: int
    output_height: int


def sniff_format(data: bytes) -> str:
    if data.startswith(PNG_SIGNATURE):
        return "PNG"
    if data.startswith(JPEG_SIGNATURE):
        return "JPEG"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP"
    raise ApiError(
        415,
        "UNSUPPORTED_MEDIA_TYPE",
        "Usa JPEG, PNG o WebP.",
    )


def _decode_failed_error() -> ApiError:
    return ApiError(
        422,
        "IMAGE_DECODE_FAILED",
        "El archivo está dañado o no es una imagen válida.",
    )


def _png_container_is_complete(data: bytes) -> bool:
    if not data.startswith(PNG_SIGNATURE):
        return False
    offset = 8
    seen_ihdr = False
    while offset + 12 <= len(data):
        length = int.from_bytes(data[offset : offset + 4], "big")
        chunk_type = data[offset + 4 : offset + 8]
        if not all(65 <= value <= 90 or 97 <= value <= 122 for value in chunk_type):
            return False
        end = offset + 12 + length
        if end > len(data):
            return False
        if not seen_ihdr:
            if chunk_type != b"IHDR" or length != 13:
                return False
            seen_ihdr = True
        if chunk_type == b"IEND":
            return length == 0 and end == len(data)
        offset = end
    return False


def _webp_container_is_complete(data: bytes) -> bool:
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return False
    riff_size = int.from_bytes(data[4:8], "little")
    if riff_size < 4 or 8 + riff_size != len(data):
        return False
    offset = 12
    seen_image_chunk = False
    while offset < len(data):
        if offset + 8 > len(data):
            return False
        chunk_type = data[offset : offset + 4]
        if not all(
            65 <= value <= 90 or 97 <= value <= 122 or 48 <= value <= 57 or value == 32
            for value in chunk_type
        ):
            return False
        length = int.from_bytes(data[offset + 4 : offset + 8], "little")
        padded = length + (length % 2)
        end = offset + 8 + padded
        if end > len(data):
            return False
        if chunk_type in (b"VP8 ", b"VP8L", b"VP8X"):
            seen_image_chunk = True
        offset = end
    return seen_image_chunk and offset == len(data)


def _jpeg_container_is_complete(data: bytes) -> bool:
    if not data.startswith(JPEG_SIGNATURE):
        return False
    offset = 2
    while offset < len(data):
        if data[offset] != 0xFF:
            return False
        marker_offset = offset + 1
        while marker_offset < len(data) and data[marker_offset] == 0xFF:
            marker_offset += 1
        if marker_offset >= len(data):
            return False
        marker = data[marker_offset]
        if marker == 0xD9:
            return marker_offset + 1 == len(data)
        if marker == 0x00 or marker == 0x01 or 0xD0 <= marker <= 0xD7:
            offset = marker_offset + 1
            continue
        if marker_offset + 2 >= len(data):
            return False
        length = int.from_bytes(data[marker_offset + 1 : marker_offset + 3], "big")
        if length < 2:
            return False
        if marker == 0xDA:
            position = marker_offset + 1 + length
            if position > len(data):
                return False
            next_segment = False
            while position + 1 < len(data):
                if data[position] != 0xFF:
                    position += 1
                    continue
                following = data[position + 1]
                if following == 0xD9:
                    return position + 2 == len(data)
                if following == 0x00 or following == 0xFF:
                    position += 1 if following == 0xFF else 2
                    continue
                if 0xD0 <= following <= 0xD7:
                    position += 2
                    continue
                offset = position
                next_segment = True
                break
            if next_segment:
                continue
            return False
        end = marker_offset + 1 + length
        if end > len(data):
            return False
        offset = end
    return False


def validate_container(data: bytes, fmt: str) -> None:
    """Rechaza contenedores truncados o con datos extra (polyglots) antes de decodificar."""
    complete = {
        "PNG": _png_container_is_complete,
        "JPEG": _jpeg_container_is_complete,
        "WEBP": _webp_container_is_complete,
    }.get(fmt)
    if complete is None or not complete(data):
        raise _decode_failed_error()


def _to_neutral_rgb(image: Image.Image) -> Image.Image:
    """Compone alpha previo sobre gris neutro para no confundir transparencia con fondo."""
    has_alpha = image.mode in {"RGBA", "LA"} or "transparency" in image.info
    if has_alpha:
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, NEUTRAL_BACKGROUND)
        background.paste(rgba, mask=rgba.getchannel("A"))
        return background
    return image.convert("RGB")


def _resize_longest_side(image: Image.Image, max_edge: int) -> Image.Image:
    longest = max(image.size)
    if longest <= max_edge:
        return image
    scale = max_edge / longest
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    return image.resize(size, Image.Resampling.LANCZOS)


def prepare_image(
    data: bytes,
    settings: Settings,
    *,
    max_edge: int | None = None,
) -> PreparedImage:
    if not data:
        raise _decode_failed_error()
    if len(data) > settings.max_upload_bytes:
        raise ApiError(
            413,
            "FILE_TOO_LARGE",
            "La imagen supera el límite de 6 MiB.",
            extra={"maxBytes": settings.max_upload_bytes},
        )
    fmt = sniff_format(data)
    validate_container(data, fmt)
    effective_max_edge = settings.max_edge if max_edge is None else min(max_edge, settings.max_edge)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                fmt = (image.format or "").upper()
                if fmt not in SUPPORTED_FORMATS:
                    raise ApiError(
                        415,
                        "UNSUPPORTED_MEDIA_TYPE",
                        "Usa JPEG, PNG o WebP.",
                    )
                if getattr(image, "is_animated", False) or getattr(image, "n_frames", 1) > 1:
                    raise ApiError(
                        415,
                        "UNSUPPORTED_MEDIA_TYPE",
                        "Las imágenes animadas no están soportadas.",
                    )
                width, height = image.size
                if (
                    width < settings.min_dimension
                    or height < settings.min_dimension
                    or width * height > settings.max_input_pixels
                ):
                    raise ApiError(
                        422,
                        "IMAGE_DIMENSIONS",
                        "La imagen debe medir al menos 64x64 y no superar 20 MP.",
                    )
                image.load()
                oriented = ImageOps.exif_transpose(image)
                try:
                    input_width, input_height = oriented.size
                    rgb = _to_neutral_rgb(oriented)
                finally:
                    if oriented is not image:
                        oriented.close()
                resized = _resize_longest_side(rgb, effective_max_edge)
                if resized is not rgb:
                    rgb.close()
                encoded = io.BytesIO()
                resized.save(encoded, format="PNG")
                return PreparedImage(
                    rgb=resized,
                    provider_png=encoded.getvalue(),
                    input_width=input_width,
                    input_height=input_height,
                    output_width=resized.width,
                    output_height=resized.height,
                )
    except ApiError:
        raise
    except Image.DecompressionBombError as exc:
        raise ApiError(
            422,
            "IMAGE_DIMENSIONS",
            "La imagen supera el límite de píxeles permitido.",
        ) from exc
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, EOFError) as exc:
        raise ApiError(
            422,
            "IMAGE_DECODE_FAILED",
            "El archivo está dañado o no es una imagen válida.",
        ) from exc


def _check_base_coverage(mask: Image.Image, settings: Settings) -> None:
    histogram = mask.histogram()
    total = mask.width * mask.height
    foreground = sum(histogram[128:])
    coverage = foreground / total if total else 0.0
    if coverage < settings.mask_min_coverage or coverage > settings.mask_max_coverage:
        raise ApiError(
            422,
            "INVALID_OUTPUT",
            "La máscara obtenida está vacía o cubre toda la imagen.",
        )


def combine_mask(
    prepared: PreparedImage,
    mask_png: bytes,
    *,
    refine: bool,
    settings: Settings,
    refinement: RefinementParams = DEFAULT_REFINEMENT,
) -> tuple[bytes, bool]:
    """Compone la máscara sobre el RGB y aplica el refinado F09 con fallback.

    Si la máscara refinada no supera la sanidad (área, componentes), se devuelve
    la máscara base sin refinar y `refined=False`. Solo se emite
    `INVALID_OUTPUT` si ni siquiera la máscara base es válida.
    """
    try:
        with Image.open(io.BytesIO(mask_png)) as opened:
            if opened.format != "PNG":
                raise ValueError("mask not PNG")
            if opened.size != prepared.rgb.size:
                raise ValueError("mask size mismatch")
            base_mask = opened.convert("L")
    except Exception as exc:
        raise ApiError(
            422,
            "INVALID_OUTPUT",
            "La inferencia no produjo una máscara válida.",
        ) from exc

    _check_base_coverage(base_mask, settings)

    refined = False
    output_rgb = prepared.rgb
    final_mask = base_mask
    if refine:
        try:
            candidate_mask, candidate_rgb = refine_mask(
                base_mask,
                prepared.rgb,
                params=refinement,
            )
            sanity = sanity_check_mask(
                candidate_mask,
                min_coverage=settings.mask_min_coverage,
                max_coverage=settings.mask_max_coverage,
                min_significant_fraction=settings.mask_min_significant_fraction,
                max_components=settings.mask_max_components,
            )
            if sanity.ok:
                final_mask = candidate_mask
                output_rgb = candidate_rgb
                refined = True
            else:
                log_event(
                    logger,
                    "refinement_fallback",
                    level=logging.WARNING,
                    reason=sanity.reason,
                    refineVersion=refinement.version,
                )
        except Exception as exc:  # el fallback protege la salida
            log_event(
                logger,
                "refinement_fallback",
                level=logging.WARNING,
                reason=type(exc).__name__,
                refineVersion=refinement.version,
            )

    rgba = output_rgb.copy()
    rgba.putalpha(final_mask)
    output = io.BytesIO()
    rgba.save(output, format="PNG", compress_level=6)
    return output.getvalue(), refined
