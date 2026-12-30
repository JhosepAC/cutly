from __future__ import annotations

import io
import struct
import zlib

import numpy as np
import pytest
from PIL import Image, ImageDraw

from app import image_processing
from app.alpha_refinement import RefinementParams
from app.errors import ApiError
from app.image_processing import combine_mask, prepare_image, sniff_format
from app.providers.fake import make_mask_png
from tests.helpers import make_jpeg, make_png, make_settings, make_webp


def test_sniff_format_detects_supported_signatures() -> None:
    assert sniff_format(make_png()) == "PNG"
    assert sniff_format(make_jpeg()) == "JPEG"
    assert sniff_format(make_webp()) == "WEBP"


@pytest.mark.parametrize("payload", [b"", b"GIF89a", b"<svg/>", b"RIFF\x00\x00\x00\x00WAVE"])
def test_sniff_format_rejects_unsupported(payload: bytes) -> None:
    with pytest.raises(ApiError) as exc_info:
        sniff_format(payload)
    assert exc_info.value.status == 415
    assert exc_info.value.code == "UNSUPPORTED_MEDIA_TYPE"


def test_prepare_image_downscales_to_requested_max_edge() -> None:
    settings = make_settings()
    prepared = prepare_image(make_png(1600, 800), settings, max_edge=512)
    try:
        assert prepared.input_width == 1600
        assert prepared.input_height == 800
        assert prepared.output_width == 512
        assert prepared.output_height == 256
        assert prepared.rgb.size == (512, 256)
        assert prepared.provider_png.startswith(b"\x89PNG\r\n\x1a\n")
    finally:
        prepared.rgb.close()


def test_prepare_image_does_not_upscale() -> None:
    settings = make_settings()
    prepared = prepare_image(make_png(80, 64), settings, max_edge=2048)
    try:
        assert prepared.output_width == 80
        assert prepared.output_height == 64
    finally:
        prepared.rgb.close()


def test_prepare_image_uses_configured_max_edge_by_default() -> None:
    settings = make_settings(max_edge=512)
    prepared = prepare_image(make_png(1024, 512), settings)
    try:
        assert prepared.rgb.size == (512, 256)
    finally:
        prepared.rgb.close()


def test_prepare_image_applies_exif_orientation() -> None:
    settings = make_settings()
    prepared = prepare_image(make_jpeg(200, 100, exif_orientation=6), settings)
    try:
        assert prepared.input_width == 100
        assert prepared.input_height == 200
        assert prepared.rgb.size == (100, 200)
    finally:
        prepared.rgb.close()


def test_prepare_image_composes_transparency_over_neutral_gray() -> None:
    image = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
    image.putpixel((10, 10), (255, 0, 0, 255))
    output = io.BytesIO()
    image.save(output, format="PNG")

    prepared = prepare_image(output.getvalue(), make_settings())
    try:
        assert prepared.rgb.getpixel((0, 0)) == (128, 128, 128)
        assert prepared.rgb.getpixel((10, 10)) == (255, 0, 0)
    finally:
        prepared.rgb.close()


def test_prepare_image_handles_la_and_palette_transparency() -> None:
    la = Image.new("LA", (72, 72), (10, 0))
    output = io.BytesIO()
    la.save(output, format="PNG")
    prepared = prepare_image(output.getvalue(), make_settings())
    try:
        assert prepared.rgb.getpixel((0, 0)) == (128, 128, 128)
    finally:
        prepared.rgb.close()

    palette = Image.new("P", (72, 72), 0)
    palette.info["transparency"] = 0
    palette_output = io.BytesIO()
    palette.save(palette_output, format="PNG", transparency=0)
    prepared_palette = prepare_image(palette_output.getvalue(), make_settings())
    try:
        assert prepared_palette.rgb.mode == "RGB"
    finally:
        prepared_palette.rgb.close()


@pytest.mark.parametrize(
    ("payload", "status", "code"),
    [
        (make_png(32, 32), 422, "IMAGE_DIMENSIONS"),
        (make_png(64, 63), 422, "IMAGE_DIMENSIONS"),
        (b"\x89PNG\r\n\x1a\n" + b"corrupt", 422, "IMAGE_DECODE_FAILED"),
        (b"<svg/>", 415, "UNSUPPORTED_MEDIA_TYPE"),
        (b"GIF89a", 415, "UNSUPPORTED_MEDIA_TYPE"),
    ],
)
def test_prepare_image_rejects_invalid_input(
    payload: bytes,
    status: int,
    code: str,
) -> None:
    with pytest.raises(ApiError) as exc_info:
        prepare_image(payload, make_settings())
    assert exc_info.value.status == status
    assert exc_info.value.code == code


def test_prepare_image_enforces_pixel_limit() -> None:
    settings = make_settings(max_input_pixels=10_000)
    with pytest.raises(ApiError) as exc_info:
        prepare_image(make_png(101, 100), settings)
    assert exc_info.value.status == 422
    assert exc_info.value.code == "IMAGE_DIMENSIONS"


def _png_with_dimensions(width: int, height: int) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(kind + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(b"\x00"))
        + chunk(b"IEND", b"")
    )


def test_prepare_image_rejects_decompression_bomb_headers() -> None:
    settings = make_settings()
    for width, height in ((50_000, 50_000), (5_000, 5_000)):
        with pytest.raises(ApiError) as exc_info:
            prepare_image(_png_with_dimensions(width, height), settings)
        assert exc_info.value.status == 422
        assert exc_info.value.code == "IMAGE_DIMENSIONS"


@pytest.mark.parametrize(
    "payload",
    [
        make_png() + b"<html><script>alert(1)</script></html>",
        make_jpeg() + b"%PDF-1.7\n",
        make_webp() + b"PK\x03\x04",
    ],
)
def test_prepare_image_rejects_trailing_polyglot_data(payload: bytes) -> None:
    with pytest.raises(ApiError) as exc_info:
        prepare_image(payload, make_settings())
    assert exc_info.value.status == 422
    assert exc_info.value.code == "IMAGE_DECODE_FAILED"


@pytest.mark.parametrize(
    "payload",
    [
        make_png()[:30],
        make_jpeg()[:10],
        make_webp()[:20],
    ],
)
def test_prepare_image_rejects_truncated_containers(payload: bytes) -> None:
    with pytest.raises(ApiError) as exc_info:
        prepare_image(payload, make_settings())
    assert exc_info.value.status == 422
    assert exc_info.value.code == "IMAGE_DECODE_FAILED"


def test_prepare_image_rejects_upload_above_limit_directly() -> None:
    settings = make_settings(max_upload_bytes=64 * 1024)
    oversize = make_png() + b"\x00" * (70 * 1024)
    with pytest.raises(ApiError) as exc_info:
        prepare_image(oversize, settings)
    assert exc_info.value.status == 413
    assert exc_info.value.code == "FILE_TOO_LARGE"
    assert exc_info.value.extra == {"maxBytes": 64 * 1024}


def test_prepare_image_accepts_progressive_jpeg() -> None:
    image = Image.new("RGB", (128, 128), (30, 120, 210))
    output = io.BytesIO()
    image.save(output, format="JPEG", progressive=True)
    prepared = prepare_image(output.getvalue(), make_settings())
    try:
        assert (prepared.input_width, prepared.input_height) == (128, 128)
    finally:
        prepared.rgb.close()


def test_prepare_image_rejects_animated_png() -> None:
    first = Image.new("RGB", (80, 80), (255, 0, 0))
    second = Image.new("RGB", (80, 80), (0, 255, 0))
    output = io.BytesIO()
    first.save(output, format="PNG", save_all=True, append_images=[second])
    with pytest.raises(ApiError) as exc_info:
        prepare_image(output.getvalue(), make_settings())
    assert exc_info.value.status == 415
    assert exc_info.value.code == "UNSUPPORTED_MEDIA_TYPE"


def test_prepare_image_maps_decompression_bomb_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def raise_bomb(*args: object, **kwargs: object) -> Image.Image:
        raise Image.DecompressionBombError("bomb")

    monkeypatch.setattr(Image, "open", raise_bomb)
    with pytest.raises(ApiError) as exc_info:
        prepare_image(make_png(), make_settings())
    assert exc_info.value.status == 422
    assert exc_info.value.code == "IMAGE_DIMENSIONS"


def test_combine_mask_outputs_rgba_png_with_original_rgb_and_mask_alpha() -> None:
    prepared = prepare_image(make_png(128, 128, color=(10, 20, 30)), make_settings())
    try:
        mask = make_mask_png((128, 128))
        png, refined = combine_mask(
            prepared,
            mask,
            refine=False,
            settings=make_settings(),
        )
        assert refined is False
    finally:
        prepared.rgb.close()

    with Image.open(io.BytesIO(png)) as result:
        assert result.mode == "RGBA"
        assert result.size == (128, 128)
        rgb = result.convert("RGB")
        assert rgb.getpixel((0, 0)) == (10, 20, 30)
        alpha = result.getchannel("A")
        assert alpha.getpixel((0, 0)) == 0
        assert alpha.getpixel((64, 64)) == 255


def test_combine_mask_refines_when_requested() -> None:
    prepared = prepare_image(make_png(128, 128), make_settings())
    try:
        png, refined = combine_mask(
            prepared,
            make_mask_png((128, 128)),
            refine=True,
            settings=make_settings(),
        )
    finally:
        prepared.rgb.close()
    assert refined is True
    with Image.open(io.BytesIO(png)) as result:
        alpha = result.getchannel("A")
        values = set(alpha.tobytes())
    assert any(0 < value < 255 for value in values)


@pytest.mark.parametrize(
    "mask_png",
    [
        b"not-a-png",
        make_jpeg(128, 128),
        make_mask_png((64, 64)),
        make_mask_png((127, 128)),
    ],
)
def test_combine_mask_rejects_malformed_or_wrong_size_masks(mask_png: bytes) -> None:
    prepared = prepare_image(make_png(128, 128), make_settings())
    try:
        with pytest.raises(ApiError) as exc_info:
            combine_mask(prepared, mask_png, refine=False, settings=make_settings())
    finally:
        prepared.rgb.close()
    assert exc_info.value.status == 422
    assert exc_info.value.code == "INVALID_OUTPUT"


@pytest.mark.parametrize("fill", [0, 255])
def test_combine_mask_rejects_empty_or_full_masks(fill: int) -> None:
    prepared = prepare_image(make_png(128, 128), make_settings())
    mask = Image.new("L", (128, 128), fill)
    output = io.BytesIO()
    mask.save(output, format="PNG")
    try:
        with pytest.raises(ApiError) as exc_info:
            combine_mask(prepared, output.getvalue(), refine=False, settings=make_settings())
    finally:
        prepared.rgb.close()
    assert exc_info.value.status == 422
    assert exc_info.value.code == "INVALID_OUTPUT"


def test_combine_mask_rejects_invalid_base_before_refining(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    prepared = prepare_image(make_png(128, 128), make_settings())
    mask = Image.new("L", (128, 128), 0)
    output = io.BytesIO()
    mask.save(output, format="PNG")

    def fail_refine(*args: object, **kwargs: object) -> tuple[Image.Image, Image.Image]:
        raise AssertionError("no debe refinar una máscara base inválida")

    monkeypatch.setattr(image_processing, "refine_mask", fail_refine)
    try:
        with pytest.raises(ApiError) as exc_info:
            combine_mask(prepared, output.getvalue(), refine=True, settings=make_settings())
    finally:
        prepared.rgb.close()
    assert exc_info.value.status == 422
    assert exc_info.value.code == "INVALID_OUTPUT"


def test_combine_mask_falls_back_to_base_when_refinement_raises(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    prepared = prepare_image(make_png(128, 128, color=(10, 20, 30)), make_settings())
    base_mask = make_mask_png((128, 128))
    events: list[tuple[str, dict[str, object]]] = []

    def boom(*args: object, **kwargs: object) -> tuple[Image.Image, Image.Image]:
        raise RuntimeError("boom")

    def record(
        logger: object,
        event: str,
        level: int = 0,
        **fields: object,
    ) -> None:
        del logger, level
        events.append((event, fields))

    monkeypatch.setattr(image_processing, "refine_mask", boom)
    monkeypatch.setattr(image_processing, "log_event", record)
    refinement = RefinementParams(version="test.1")
    try:
        png, refined = combine_mask(
            prepared,
            base_mask,
            refine=True,
            settings=make_settings(),
            refinement=refinement,
        )
    finally:
        prepared.rgb.close()

    assert refined is False
    assert events == [
        (
            "refinement_fallback",
            {"reason": "RuntimeError", "refineVersion": "test.1"},
        )
    ]
    with Image.open(io.BytesIO(base_mask)) as expected, Image.open(io.BytesIO(png)) as result:
        assert np.array_equal(
            np.asarray(result.getchannel("A")),
            np.asarray(expected.convert("L")),
        )
        assert result.convert("RGB").getpixel((0, 0)) == (10, 20, 30)


def test_combine_mask_falls_back_when_refined_mask_fails_sanity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    prepared = prepare_image(make_png(128, 128, color=(10, 20, 30)), make_settings())
    mask = Image.new("L", (128, 128), 0)
    draw = ImageDraw.Draw(mask)
    draw.rectangle((10, 10, 25, 25), fill=255)
    draw.rectangle((90, 90, 105, 105), fill=255)
    mask_output = io.BytesIO()
    mask.save(mask_output, format="PNG")
    events: list[tuple[str, dict[str, object]]] = []

    def record(
        logger: object,
        event: str,
        level: int = 0,
        **fields: object,
    ) -> None:
        del logger, level
        events.append((event, fields))

    settings = make_settings(mask_max_components=1)
    monkeypatch.setattr(image_processing, "log_event", record)
    try:
        png, refined = combine_mask(
            prepared,
            mask_output.getvalue(),
            refine=True,
            settings=settings,
        )
    finally:
        prepared.rgb.close()

    assert refined is False
    assert events == [
        (
            "refinement_fallback",
            {"reason": "too_many_components", "refineVersion": "f09.1"},
        )
    ]
    with Image.open(io.BytesIO(png)) as result:
        assert np.array_equal(
            np.asarray(result.getchannel("A")),
            np.asarray(mask),
        )
        assert result.convert("RGB").getpixel((64, 64)) == (10, 20, 30)


def test_4k_transparent_input_is_normalized_and_refined_at_2048() -> None:
    image = Image.new("RGBA", (4096, 2160), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((1024, 340, 3072, 1820), fill=(200, 80, 40, 255))
    raw = io.BytesIO()
    image.save(raw, format="PNG")
    settings = make_settings()

    prepared = prepare_image(raw.getvalue(), settings)
    try:
        assert prepared.input_width == 4096
        assert prepared.input_height == 2160
        assert (prepared.output_width, prepared.output_height) == (2048, 1080)
        assert prepared.rgb.getpixel((0, 0)) == (128, 128, 128)

        mask = Image.new("L", (2048, 1080), 0)
        mask_draw = ImageDraw.Draw(mask)
        mask_draw.ellipse((512, 170, 1536, 910), fill=255)
        mask_output = io.BytesIO()
        mask.save(mask_output, format="PNG")

        png, refined = combine_mask(
            prepared,
            mask_output.getvalue(),
            refine=True,
            settings=settings,
        )
    finally:
        prepared.rgb.close()

    assert refined is True
    with Image.open(io.BytesIO(png)) as result:
        assert result.mode == "RGBA"
        assert result.size == (2048, 1080)
        alpha_values = set(result.getchannel("A").tobytes())
        assert 0 in alpha_values
        assert 255 in alpha_values
        assert any(0 < value < 255 for value in alpha_values)
