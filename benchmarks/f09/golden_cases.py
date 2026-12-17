"""Set dorado sintético F09: pelo, pelaje, cristal, logos y bajo contraste.

Las imágenes son deterministas (semilla fija), pequeñas y sin datos personales.
Cada caso incluye un alpha ground-truth, una máscara base degradada que simula
la salida del modelo y los colores de primer plano/fondo para medir halo tras
componer sobre fondos nuevos.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageDraw, ImageFilter

SIZE = 256
GENERATOR_VERSION = "f09.golden.1"
NEW_BACKGROUNDS: tuple[tuple[int, int, int], ...] = (
    (255, 255, 255),
    (18, 20, 24),
    (214, 48, 132),
)


@dataclass(frozen=True)
class GoldenCase:
    id: str
    category: str
    seed: int
    image: Image.Image
    gt_alpha: Image.Image
    baseline_alpha: Image.Image
    foreground: Image.Image
    background: Image.Image
    new_backgrounds: tuple[tuple[int, int, int], ...] = NEW_BACKGROUNDS


def _uint8(values: NDArray[np.floating]) -> NDArray[np.uint8]:
    return np.asarray(np.clip(np.round(values), 0.0, 255.0), dtype=np.uint8)


def _composite(
    foreground: NDArray[np.uint8],
    background: NDArray[np.uint8],
    alpha: NDArray[np.uint8],
) -> NDArray[np.uint8]:
    a = alpha.astype(np.float32) / 255.0
    return _uint8(
        foreground.astype(np.float32) * a[:, :, None]
        + background.astype(np.float32) * (1.0 - a[:, :, None])
    )


def composite_over(
    foreground: NDArray[np.uint8] | Image.Image,
    alpha: NDArray[np.uint8] | Image.Image,
    background: tuple[int, int, int],
) -> NDArray[np.uint8]:
    """Compone RGBA (RGB + alpha) sobre un color de fondo opaco."""
    fg_arr = (
        foreground
        if isinstance(foreground, np.ndarray)
        else np.asarray(foreground.convert("RGB"), dtype=np.uint8)
    )
    alpha_arr = (
        alpha
        if isinstance(alpha, np.ndarray)
        else np.asarray(alpha.convert("L"), dtype=np.uint8)
    )
    bg = np.empty_like(fg_arr)
    bg[:, :] = background
    return _composite(fg_arr, bg, alpha_arr)


def _gradient_background(
    rng: np.random.Generator,
    base: tuple[int, int, int],
    *,
    spread: float = 12.0,
    texture: float = 4.0,
) -> NDArray[np.uint8]:
    height = width = SIZE
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    ramp = xx / max(width - 1, 1) - 0.5
    vertical = yy / max(height - 1, 1) - 0.5
    array = np.empty((height, width, 3), dtype=np.float32)
    for channel in range(3):
        array[:, :, channel] = (
            base[channel]
            + spread * (channel - 1) * ramp
            + 0.5 * spread * vertical * (2 - channel)
            + rng.normal(0.0, texture, size=(height, width))
        )
    return _uint8(array)


def _textured_foreground(
    base: tuple[int, int, int],
    rng: np.random.Generator,
    *,
    texture: float = 8.0,
    gradient: float = 18.0,
) -> NDArray[np.uint8]:
    height = width = SIZE
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    ramp = (xx + yy) / (2 * (width - 1)) - 0.5
    array = np.empty((height, width, 3), dtype=np.float32)
    for channel in range(3):
        array[:, :, channel] = (
            base[channel]
            + gradient * ramp * (1 if channel % 2 == 0 else -1)
            + rng.normal(0.0, texture, size=(height, width))
        )
    return _uint8(array)


def _high_res_draw_mask(draw_fn: object) -> Image.Image:
    scale = 2
    canvas = Image.new("L", (SIZE * scale, SIZE * scale), 0)
    draw = ImageDraw.Draw(canvas)
    if callable(draw_fn):
        draw_fn(draw, scale)
    return canvas.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def _degrade_mask(
    gt_alpha: Image.Image,
    rng: np.random.Generator,
    *,
    blur_radius: float,
    noise: float = 0.035,
    specks: int = 6,
    holes: int = 3,
    gain: float = 1.08,
) -> Image.Image:
    blurred = gt_alpha.filter(ImageFilter.GaussianBlur(blur_radius))
    array = np.asarray(blurred, dtype=np.float32) / 255.0
    array = np.clip(array * gain + rng.normal(0.0, noise, size=array.shape), 0.0, 1.0)
    degraded = Image.fromarray(_uint8(array * 255.0))
    draw = ImageDraw.Draw(degraded)

    for _ in range(specks):
        x = int(rng.integers(3, SIZE - 6))
        y = int(rng.integers(3, SIZE - 6))
        radius = int(rng.integers(1, 3))
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=255)

    foreground_coords = np.argwhere(np.asarray(gt_alpha) > 220)
    if holes and len(foreground_coords):
        for _ in range(holes):
            y, x = foreground_coords[int(rng.integers(0, len(foreground_coords)))]
            x = int(x)
            y = int(y)
            draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=0)
    return degraded


def _make_hair(
    seed: int, variant: int
) -> tuple[Image.Image, Image.Image, NDArray[np.uint8], NDArray[np.uint8]]:
    rng = np.random.default_rng(seed)

    def draw_shape(draw: ImageDraw.ImageDraw, scale: int) -> None:
        cx = (128 + (variant % 3 - 1) * 12) * scale
        head_y = 176 * scale
        rx, ry = 48 * scale, 60 * scale
        draw.ellipse((cx - rx, head_y - ry, cx + rx, head_y + ry), fill=255)
        draw.pieslice(
            (cx - rx - 6 * scale, head_y - ry - 10 * scale, cx + rx + 6 * scale, head_y + 6 * scale),
            180,
            360,
            fill=255,
        )
        strand_count = 38 + variant * 4
        for index in range(strand_count):
            angle = np.pi * (1.05 + 0.95 * index / max(strand_count - 1, 1))
            start_x = cx + np.cos(angle) * rx * 0.82
            start_y = head_y - ry * 0.25 - abs(np.sin(angle)) * ry * 0.65
            length = (42 + rng.uniform(-12, 30)) * scale
            sway = rng.uniform(-28, 28) * scale
            end_x = start_x + np.cos(angle) * length * 0.45 + sway
            end_y = start_y - length * (0.65 + rng.uniform(0.0, 0.3))
            mid_x = (start_x + end_x) / 2 + rng.uniform(-16, 16) * scale
            mid_y = (start_y + end_y) / 2 - rng.uniform(0, 12) * scale
            width = max(1, int(round((2.2 + rng.uniform(-0.5, 1.2)) * scale)))
            draw.line([(start_x, start_y), (mid_x, mid_y), (end_x, end_y)], fill=255, width=width)

    gt_alpha = _high_res_draw_mask(draw_shape)
    foreground = _textured_foreground((88, 54, 34 + variant * 3), rng, texture=7.0)
    bg_base = [(60, 150, 185), (230, 190, 120), (120, 180, 130), (165, 130, 205), (220, 120, 110)][
        variant % 5
    ]
    background = _gradient_background(rng, bg_base, spread=18.0)
    baseline = _degrade_mask(
        gt_alpha,
        rng,
        blur_radius=1.15,
        noise=0.03,
        specks=7,
        holes=2,
        gain=1.1,
    )
    return gt_alpha, baseline, foreground, background


def _make_fur(
    seed: int, variant: int
) -> tuple[Image.Image, Image.Image, NDArray[np.uint8], NDArray[np.uint8]]:
    rng = np.random.default_rng(seed)

    def draw_shape(draw: ImageDraw.ImageDraw, scale: int) -> None:
        cx = (128 + (variant % 2) * 10 - 5) * scale
        cy = (138 + (variant // 2) * 6) * scale
        points: list[tuple[float, float]] = []
        steps = 110
        for index in range(steps):
            angle = 2 * np.pi * index / steps
            base = 1.0 + 0.09 * np.sin(7 * angle + variant) + 0.05 * np.cos(13 * angle)
            spike = 0.12 if index % 3 == 0 else 0.0
            radius = base + spike + rng.uniform(-0.035, 0.035)
            x = cx + np.cos(angle) * 74 * scale * radius
            y = cy + np.sin(angle) * 82 * scale * radius
            points.append((x, y))
        draw.polygon(points, fill=255)
        for index in range(90):
            angle = 2 * np.pi * index / 90
            r0 = (70 + rng.uniform(-4, 4)) * scale
            r1 = r0 + rng.uniform(10, 24) * scale
            x0 = cx + np.cos(angle) * r0
            y0 = cy + np.sin(angle) * r0 * 1.08
            x1 = cx + np.cos(angle + rng.uniform(-0.08, 0.08)) * r1
            y1 = cy + np.sin(angle + rng.uniform(-0.08, 0.08)) * r1 * 1.12
            draw.line([(x0, y0), (x1, y1)], fill=255, width=int(rng.integers(2, 5)))

    gt_alpha = _high_res_draw_mask(draw_shape).filter(ImageFilter.GaussianBlur(0.7))
    foreground = _textured_foreground((166, 112, 62 + variant * 4), rng, texture=10.0, gradient=24.0)
    bg_base = [(54, 112, 168), (196, 196, 202), (86, 140, 96), (84, 70, 124), (205, 160, 95)][variant % 5]
    background = _gradient_background(rng, bg_base, spread=15.0, texture=5.0)
    baseline = _degrade_mask(
        gt_alpha,
        rng,
        blur_radius=1.25,
        noise=0.04,
        specks=6,
        holes=2,
        gain=1.12,
    )
    return gt_alpha, baseline, foreground, background


def _make_glass(
    seed: int, variant: int
) -> tuple[Image.Image, Image.Image, NDArray[np.uint8], NDArray[np.uint8]]:
    rng = np.random.default_rng(seed)

    def draw_shape(draw: ImageDraw.ImageDraw, scale: int) -> None:
        offset = (variant % 3 - 1) * 8 * scale
        if variant % 2 == 0:
            draw.rounded_rectangle(
                (78 * scale + offset, 58 * scale, 178 * scale + offset, 226 * scale),
                radius=18 * scale,
                fill=255,
            )
            draw.rectangle(
                (106 * scale + offset, 30 * scale, 150 * scale + offset, 70 * scale),
                fill=255,
            )
        else:
            draw.polygon(
                [
                    (128 * scale + offset, 26 * scale),
                    (190 * scale + offset, 222 * scale),
                    (66 * scale + offset, 222 * scale),
                ],
                fill=255,
            )

    shape = _high_res_draw_mask(draw_shape)
    shape_arr = np.asarray(shape, dtype=np.float32) / 255.0
    yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    highlight = np.exp(
        -(((xx - (96 + variant * 8)) / 18.0) ** 2 + ((yy - 130) / 74.0) ** 2)
    ).astype(np.float32)
    alpha_float = np.clip(shape_arr * (0.62 + 0.08 * highlight), 0.0, 0.78)
    gt_alpha = Image.fromarray(_uint8(alpha_float * 255.0))
    foreground = _textured_foreground((206, 232, 245), rng, texture=4.0, gradient=10.0)
    background = _gradient_background(
        rng,
        [(52, 92, 124), (146, 104, 72), (72, 118, 104), (112, 82, 132)][variant % 4],
        spread=22.0,
        texture=3.0,
    )
    baseline = _degrade_mask(
        gt_alpha,
        rng,
        blur_radius=1.2,
        noise=0.02,
        specks=4,
        holes=1,
        gain=1.02,
    )
    return gt_alpha, baseline, foreground, background


def _make_logo(
    seed: int, variant: int
) -> tuple[Image.Image, Image.Image, NDArray[np.uint8], NDArray[np.uint8]]:
    rng = np.random.default_rng(seed)

    def draw_shape(draw: ImageDraw.ImageDraw, scale: int) -> None:
        shift = (variant - 2) * 4 * scale
        draw.ellipse(
            (48 * scale + shift, 48 * scale, 122 * scale + shift, 122 * scale),
            outline=255,
            width=10 * scale,
        )
        draw.rounded_rectangle(
            (140 * scale + shift, 48 * scale, 218 * scale + shift, 74 * scale),
            radius=6 * scale,
            fill=255,
        )
        draw.rounded_rectangle(
            (140 * scale + shift, 92 * scale, 200 * scale + shift, 116 * scale),
            radius=6 * scale,
            fill=255,
        )
        draw.rectangle(
            (60 * scale + shift, 156 * scale, 212 * scale + shift, 176 * scale),
            fill=255,
        )
        draw.polygon(
            [
                (128 * scale + shift, 186 * scale),
                (146 * scale + shift, 218 * scale),
                (110 * scale + shift, 218 * scale),
            ],
            fill=255,
        )
        for dot in range(3):
            cx = (72 + dot * 26) * scale + shift
            cy = 208 * scale
            draw.ellipse((cx - 5 * scale, cy - 5 * scale, cx + 5 * scale, cy + 5 * scale), fill=255)

    gt_alpha = _high_res_draw_mask(draw_shape).filter(ImageFilter.GaussianBlur(0.35))
    foreground = _textured_foreground((24, 42, 96), rng, texture=1.5, gradient=8.0)
    background = _gradient_background(
        rng,
        [(244, 214, 56), (235, 235, 238), (66, 188, 176), (242, 132, 92)][variant % 4],
        spread=6.0,
        texture=2.0,
    )
    baseline = _degrade_mask(
        gt_alpha,
        rng,
        blur_radius=1.05,
        noise=0.025,
        specks=10,
        holes=5,
        gain=1.02,
    )
    return gt_alpha, baseline, foreground, background


def _make_low_contrast(
    seed: int, variant: int
) -> tuple[Image.Image, Image.Image, NDArray[np.uint8], NDArray[np.uint8]]:
    rng = np.random.default_rng(seed)

    def draw_shape(draw: ImageDraw.ImageDraw, scale: int) -> None:
        cx = (126 + (variant % 2) * 8) * scale
        cy = 132 * scale
        if variant % 2 == 0:
            draw.ellipse((cx - 58 * scale, cy - 72 * scale, cx + 58 * scale, cy + 72 * scale), fill=255)
            draw.rectangle((cx - 30 * scale, cy + 56 * scale, cx + 30 * scale, 232 * scale), fill=255)
        else:
            draw.polygon(
                [
                    (cx, 42 * scale),
                    (cx + 68 * scale, 118 * scale),
                    (cx + 46 * scale, 226 * scale),
                    (cx - 46 * scale, 226 * scale),
                    (cx - 68 * scale, 118 * scale),
                ],
                fill=255,
            )

    gt_alpha = _high_res_draw_mask(draw_shape).filter(ImageFilter.GaussianBlur(1.6))
    bg_base = [(132, 136, 140), (146, 138, 126), (118, 132, 138), (128, 126, 134)][variant % 4]
    fg_base = (bg_base[0] - 18, bg_base[1] - 14, bg_base[2] - 10)
    foreground = _textured_foreground(fg_base, rng, texture=5.0, gradient=12.0)
    background = _gradient_background(rng, bg_base, spread=14.0, texture=6.0)
    baseline = _degrade_mask(
        gt_alpha,
        rng,
        blur_radius=1.7,
        noise=0.045,
        specks=5,
        holes=2,
        gain=1.06,
    )
    return gt_alpha, baseline, foreground, background


_BUILDERS = {
    "hair": _make_hair,
    "fur": _make_fur,
    "glass": _make_glass,
    "logo": _make_logo,
    "low_contrast": _make_low_contrast,
}

_CASE_COUNTS = {
    "hair": 5,
    "fur": 5,
    "glass": 5,
    "logo": 5,
    "low_contrast": 4,
}


def build_golden_cases() -> list[GoldenCase]:
    """Construye los 24 casos deterministas del set dorado F09."""
    cases: list[GoldenCase] = []
    seed = 9000
    for category, count in _CASE_COUNTS.items():
        builder = _BUILDERS[category]
        for variant in range(count):
            seed += 1
            gt_alpha, baseline, foreground, background = builder(seed, variant)
            image = Image.fromarray(_composite(foreground, background, np.asarray(gt_alpha)))
            ground_truth = gt_alpha
            baseline_image = baseline
            cases.append(
                GoldenCase(
                    id=f"{category}_{variant:02d}",
                    category=category,
                    seed=seed,
                    image=image,
                    gt_alpha=ground_truth,
                    baseline_alpha=baseline_image,
                    foreground=Image.fromarray(foreground),
                    background=Image.fromarray(background),
                )
            )
    return cases


def build_golden_case_index() -> list[dict[str, object]]:
    return [
        {
            "id": case.id,
            "category": case.category,
            "seed": case.seed,
            "size": list(case.image.size),
        }
        for case in build_golden_cases()
    ]
