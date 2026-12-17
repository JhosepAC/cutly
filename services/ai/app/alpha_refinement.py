"""Refinado conservador de máscaras alpha y decontaminación de color (F09).

El pipeline es determinista y versionado mediante `RefinementParams.version`.
No conoce HTTP ni almacena imágenes: recibe imágenes PIL en memoria y devuelve
alpha/RGB refinados. Cualquier fallo de sanidad se resuelve en
`app.image_processing` volviendo a la máscara base del proveedor.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import cast

import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageFilter

REFINEMENT_VERSION = "f09.1"

ALPHA_THRESHOLD = 128
_EPSILON = 1e-6


@dataclass(frozen=True)
class RefinementParams:
    """Parámetros conservadores y versionados del refinado de alpha.

    Los defaults se eligieron con el set dorado `benchmarks/f09` buscando que
    ninguna categoría empeore de media y que el halo de borde baje en los 24
    casos. La erosión queda disponible pero desactivada por defecto
    (`erode_strength=0`) porque erosionar máscaras ya ajustadas perjudica
    cristal, pelo y logos finos.
    """

    version: str = REFINEMENT_VERSION
    # Limpieza morfológica de ruido y agujeros pequeños. Las fracciones escalan
    # con el tamaño de la máscara (2048 -> ~21 px de componente mínimo y ~8 px
    # de agujero máximo); los mínimos protegen imágenes de test pequeñas.
    min_component_px: int = 1
    min_component_fraction: float = 0.000005
    max_hole_px: int = 9
    max_hole_fraction: float = 0.000002
    # Erode/feather controlado.
    erode_px: int = 1
    erode_strength: float = 0.0
    erode_min_local_support: int = 6
    feather_radius: float = 0.2
    # Filtro guiado por luminancia para alinear el borde con la imagen.
    guided_radius: int = 3
    guided_eps: float = 0.0001
    guided_strength: float = 0.1
    guided_preblur: float = 0.0
    # Despill/decontaminación de color del primer plano en el borde.
    despill_strength: float = 0.85
    despill_radius: float = 4.0
    despill_alpha_floor: float = 0.15
    despill_core_threshold: float = 0.8
    despill_background_threshold: float = 0.15


DEFAULT_REFINEMENT = RefinementParams()


@dataclass(frozen=True)
class MaskSanity:
    """Resultado de las comprobaciones de sanidad de una máscara."""

    ok: bool
    coverage: float
    components: int
    largest_component_fraction: float
    reason: str | None = None


@dataclass(frozen=True)
class _RunLabeling:
    rows: NDArray[np.int32]
    starts: NDArray[np.int32]
    ends: NDArray[np.int32]
    roots: NDArray[np.int32]
    areas: NDArray[np.int64]
    touches_border: NDArray[np.bool_]


def _label_runs(binary: NDArray[np.bool_]) -> _RunLabeling:
    """Etiqueta componentes conexas (8-conectividad) mediante runs por fila."""
    height, width = binary.shape
    empty = _RunLabeling(
        rows=np.empty(0, dtype=np.int32),
        starts=np.empty(0, dtype=np.int32),
        ends=np.empty(0, dtype=np.int32),
        roots=np.empty(0, dtype=np.int32),
        areas=np.empty(0, dtype=np.int64),
        touches_border=np.empty(0, dtype=np.bool_),
    )
    if not binary.any():
        return empty

    padded = np.zeros((height, width + 2), dtype=np.int8)
    padded[:, 1:-1] = binary
    diff = np.diff(padded, axis=1)
    start_rows, start_cols = np.nonzero(diff == 1)
    _, end_cols = np.nonzero(diff == -1)
    run_count = len(start_rows)

    rows = np.asarray(start_rows, dtype=np.int32)
    starts = np.asarray(start_cols, dtype=np.int32)
    ends = np.asarray(end_cols, dtype=np.int32)
    rows_list = rows.tolist()
    starts_list = starts.tolist()
    ends_list = ends.tolist()

    parent = list(range(run_count))
    size = [1] * run_count

    def find(node: int) -> int:
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    def union(left: int, right: int) -> None:
        root_left = find(left)
        root_right = find(right)
        if root_left == root_right:
            return
        if size[root_left] < size[root_right]:
            root_left, root_right = root_right, root_left
        parent[root_right] = root_left
        size[root_left] += size[root_right]

    prev_row = -1
    prev_begin = 0
    prev_end = 0
    index = 0
    while index < run_count:
        row = rows_list[index]
        row_begin = index
        while index < run_count and rows_list[index] == row:
            index += 1
        row_end = index

        if row == prev_row + 1:
            left = prev_begin
            for current in range(row_begin, row_end):
                cur_start = starts_list[current]
                cur_end = ends_list[current]
                while left < prev_end and ends_list[left] < cur_start:
                    left += 1
                probe = left
                while probe < prev_end and starts_list[probe] <= cur_end:
                    union(current, probe)
                    probe += 1
        prev_row = row
        prev_begin = row_begin
        prev_end = row_end

    roots_by_run = [find(run) for run in range(run_count)]
    root_to_index: dict[int, int] = {}
    compact_roots = np.empty(run_count, dtype=np.int32)
    areas: list[int] = []
    touches: list[bool] = []
    for run in range(run_count):
        root = roots_by_run[run]
        compact = root_to_index.get(root)
        if compact is None:
            compact = len(areas)
            root_to_index[root] = compact
            areas.append(0)
            touches.append(False)
        compact_roots[run] = compact
        areas[compact] += int(ends_list[run] - starts_list[run])
        row = rows_list[run]
        start = starts_list[run]
        end = ends_list[run]
        if row == 0 or row == height - 1 or start == 0 or end == width:
            touches[compact] = True

    return _RunLabeling(
        rows=rows,
        starts=starts,
        ends=ends,
        roots=compact_roots,
        areas=np.asarray(areas, dtype=np.int64),
        touches_border=np.asarray(touches, dtype=np.bool_),
    )


def analyze_mask_components(mask: Image.Image) -> tuple[int, int]:
    """Devuelve (número de componentes, área de la componente mayor)."""
    alpha = np.asarray(mask.convert("L"), dtype=np.uint8)
    labeling = _label_runs(alpha >= ALPHA_THRESHOLD)
    if labeling.areas.size == 0:
        return 0, 0
    return int(labeling.areas.size), int(labeling.areas.max())


def sanity_check_mask(
    mask: Image.Image,
    *,
    min_coverage: float,
    max_coverage: float,
    min_significant_fraction: float,
    max_components: int,
) -> MaskSanity:
    """Valida área, componentes conexas y presencia de un componente relevante."""
    alpha = np.asarray(mask.convert("L"), dtype=np.uint8)
    total = int(alpha.size)
    if total == 0:
        return MaskSanity(False, 0.0, 0, 0.0, "empty")
    foreground = alpha >= ALPHA_THRESHOLD
    coverage = float(foreground.mean())
    labeling = _label_runs(foreground)
    components = int(labeling.areas.size)
    largest = int(labeling.areas.max()) if components else 0
    largest_fraction = largest / total
    if coverage < min_coverage:
        return MaskSanity(False, coverage, components, largest_fraction, "coverage_low")
    if coverage > max_coverage:
        return MaskSanity(False, coverage, components, largest_fraction, "coverage_high")
    if components == 0:
        return MaskSanity(False, coverage, components, largest_fraction, "no_components")
    if components > max_components:
        return MaskSanity(False, coverage, components, largest_fraction, "too_many_components")
    if largest_fraction < min_significant_fraction:
        return MaskSanity(False, coverage, components, largest_fraction, "no_significant_component")
    return MaskSanity(True, coverage, components, largest_fraction)


def _cleanup_alpha(
    alpha: NDArray[np.uint8],
    params: RefinementParams,
) -> NDArray[np.uint8]:
    """Elimina componentes pequeños y rellena agujeros interiores pequeños."""
    total = int(alpha.size)
    min_component = max(
        params.min_component_px,
        round(total * params.min_component_fraction),
    )
    max_hole = max(
        params.max_hole_px,
        round(total * params.max_hole_fraction),
    )
    result = alpha.copy()

    labeling = _label_runs(alpha >= ALPHA_THRESHOLD)
    if labeling.areas.size:
        rows = labeling.rows.tolist()
        starts = labeling.starts.tolist()
        ends = labeling.ends.tolist()
        roots = labeling.roots.tolist()
        areas = labeling.areas.tolist()
        for index in range(len(rows)):
            if areas[roots[index]] < min_component:
                result[rows[index], starts[index] : ends[index]] = 0

    holes = ~(result >= ALPHA_THRESHOLD)
    hole_labeling = _label_runs(holes)
    if hole_labeling.areas.size:
        rows = hole_labeling.rows.tolist()
        starts = hole_labeling.starts.tolist()
        ends = hole_labeling.ends.tolist()
        roots = hole_labeling.roots.tolist()
        areas = hole_labeling.areas.tolist()
        touches = hole_labeling.touches_border.tolist()
        foreground_values = result[result >= ALPHA_THRESHOLD]
        opaque_mean = float(foreground_values.mean()) if foreground_values.size else 255.0
        fill_value = 255 if opaque_mean >= 220.0 else round(float(np.median(foreground_values)))
        for index in range(len(rows)):
            root = roots[index]
            if not touches[root] and areas[root] <= max_hole:
                result[rows[index], starts[index] : ends[index]] = fill_value
    return result


def _box_mean(image: NDArray[np.float32], radius: int) -> NDArray[np.float32]:
    """Media de caja 2D con padding replicado (separabale, O(N))."""
    if radius <= 0:
        return image
    window = 2 * radius + 1
    padded_x = np.pad(image, ((0, 0), (radius, radius)), mode="edge")
    zeros_x = np.zeros((padded_x.shape[0], 1), dtype=np.float32)
    cumsum_x = np.cumsum(np.concatenate([zeros_x, padded_x], axis=1), axis=1, dtype=np.float32)
    sums_x = cumsum_x[:, window:] - cumsum_x[:, :-window]
    mean_x = np.asarray(sums_x / window, dtype=np.float32)

    padded_y = np.pad(mean_x, ((radius, radius), (0, 0)), mode="edge")
    zeros_y = np.zeros((1, padded_y.shape[1]), dtype=np.float32)
    cumsum_y = np.cumsum(np.concatenate([zeros_y, padded_y], axis=0), axis=0, dtype=np.float32)
    sums_y = cumsum_y[window:, :] - cumsum_y[:-window, :]
    return np.asarray(sums_y / window, dtype=np.float32)


def _guided_filter(
    rgb: Image.Image,
    alpha: NDArray[np.float32],
    *,
    radius: int,
    eps: float,
    strength: float,
    preblur: float,
) -> NDArray[np.float32]:
    rgb_array = np.asarray(rgb.convert("RGB"), dtype=np.float32) / 255.0
    guide = (
        0.299 * rgb_array[:, :, 0] + 0.587 * rgb_array[:, :, 1] + 0.114 * rgb_array[:, :, 2]
    ).astype(np.float32)
    if preblur > 0:
        guide_image = Image.fromarray(
            cast(NDArray[np.uint8], np.asarray(np.round(guide * 255.0), dtype=np.uint8))
        )
        blurred = guide_image.filter(ImageFilter.GaussianBlur(preblur))
        guide = np.asarray(blurred, dtype=np.float32) / 255.0
    mean_i = _box_mean(guide, radius)
    mean_p = _box_mean(alpha, radius)
    corr_i = _box_mean(guide * guide, radius)
    corr_ip = _box_mean(guide * alpha, radius)
    var_i = corr_i - mean_i * mean_i
    cov_ip = corr_ip - mean_i * mean_p
    a = np.asarray(cov_ip / (var_i + eps), dtype=np.float32)
    b = np.asarray(mean_p - a * mean_i, dtype=np.float32)
    mean_a = _box_mean(a, radius)
    mean_b = _box_mean(b, radius)
    filtered = mean_a * guide + mean_b
    blended = alpha * (1.0 - strength) + filtered * strength
    return np.asarray(np.clip(blended, 0.0, 1.0), dtype=np.float32)


def _blurred_weighted_rgb(
    rgb: NDArray[np.uint8],
    weight: NDArray[np.bool_],
    radius: float,
) -> tuple[NDArray[np.float32], NDArray[np.float32]]:
    weight_float = weight.astype(np.float32)
    weighted = np.asarray(
        np.round(rgb.astype(np.float32) * weight_float[:, :, None]),
        dtype=np.uint8,
    )
    blurred_weighted = Image.fromarray(weighted).filter(ImageFilter.GaussianBlur(radius))
    weight_image = Image.fromarray(
        np.asarray(np.round(weight_float * 255.0), dtype=np.uint8)
    ).filter(ImageFilter.GaussianBlur(radius))
    blurred_rgb = np.asarray(blurred_weighted, dtype=np.float32)
    blurred_weight = np.asarray(weight_image, dtype=np.float32) / 255.0
    return blurred_rgb, blurred_weight


def _decontaminate_rgb(
    rgb: Image.Image,
    alpha_image: Image.Image,
    params: RefinementParams,
) -> Image.Image:
    """Estima color de primer plano en bordes para quitar el halo del fondo.

    Solo actúa donde hay núcleo opaco cercano y el alpha es intermedio; en
    objetos totalmente semitransparentes (p. ej. cristal) no inventa color.
    """
    if params.despill_strength <= 0 or params.despill_radius <= 0:
        return rgb.copy()

    rgb_array = np.asarray(rgb.convert("RGB"), dtype=np.uint8)
    alpha = np.asarray(alpha_image, dtype=np.float32) / 255.0
    core = alpha >= params.despill_core_threshold
    background = alpha <= params.despill_background_threshold
    if not core.any():
        return rgb.copy()

    fg_blurred, fg_weight = _blurred_weighted_rgb(rgb_array, core, params.despill_radius)
    fg_valid = fg_weight > 0.03
    fg_propagated = fg_blurred / np.maximum(fg_weight[:, :, None], _EPSILON)

    fg_estimate = fg_propagated
    if background.any():
        bg_blurred, bg_weight = _blurred_weighted_rgb(rgb_array, background, params.despill_radius)
        bg_valid = bg_weight > 0.03
        bg_estimate = bg_blurred / np.maximum(bg_weight[:, :, None], _EPSILON)
        floor = max(params.despill_alpha_floor, 0.02)
        safe_alpha = np.maximum(alpha, floor)
        unmixed = (
            rgb_array.astype(np.float32) - (1.0 - alpha)[:, :, None] * bg_estimate
        ) / safe_alpha[:, :, None]
        unmixed = np.clip(unmixed, 0.0, 255.0)
        unmix_weight = np.clip((alpha - floor) / max(0.35 - floor, 0.05), 0.0, 1.0)
        use_unmix = bg_valid & (unmix_weight > 0.0)
        fg_estimate = np.where(
            use_unmix[:, :, None],
            unmixed * unmix_weight[:, :, None] + fg_propagated * (1.0 - unmix_weight[:, :, None]),
            fg_propagated,
        )

    edge_weight = np.clip(1.0 - np.abs(2.0 * alpha - 1.0), 0.0, 1.0)
    mask_blend = (edge_weight * params.despill_strength)[:, :, None] * fg_valid[:, :, None]
    observed = rgb_array.astype(np.float32)
    result = observed + mask_blend * (fg_estimate - observed)
    result = np.where(
        ((alpha > 0.0) & (alpha < 1.0))[:, :, None],
        result,
        observed,
    )
    return Image.fromarray(np.asarray(np.clip(np.round(result), 0, 255), dtype=np.uint8))


def _erode_alpha(
    alpha_image: Image.Image,
    *,
    erode_px: int,
    strength: float,
    min_local_support: int,
) -> Image.Image:
    """Erode suave 1 px solo en bordes de estructuras gruesas.

    En vez de un mínimo 3x3 sobre valores continuos (que cerca del umbral 128
    crea ruido y agujeros, y destruye cristal/pelo fino), se erosiona la máscara
    binaria 1 px y se atenúa el alpha solo en la banda exterior recortada con
    soporte local suficiente. Los trazos finos (pelo/pelaje de 1-2 px) quedan
    protegidos para no perder detalle.
    """
    if erode_px <= 0 or strength <= 0:
        return alpha_image
    alpha = np.asarray(alpha_image, dtype=np.uint8)
    foreground = alpha >= ALPHA_THRESHOLD
    binary = Image.fromarray(np.asarray(foreground, dtype=np.uint8) * np.uint8(255))
    eroded = np.asarray(
        binary.filter(ImageFilter.MinFilter(2 * erode_px + 1)),
        dtype=np.uint8,
    )
    padded = np.pad(foreground.astype(np.uint8), 1, mode="constant")
    support = np.zeros(foreground.shape, dtype=np.uint8)
    for dy in range(2 * erode_px + 1):
        for dx in range(2 * erode_px + 1):
            support += padded[dy : dy + foreground.shape[0], dx : dx + foreground.shape[1]]
    apply_band = ((eroded == 0) & foreground & (support >= min_local_support)).astype(np.float32)
    factor = 1.0 - np.clip(strength, 0.0, 1.0) * apply_band
    result = np.asarray(
        np.clip(np.round(alpha.astype(np.float32) * factor), 0, 255),
        dtype=np.uint8,
    )
    return Image.fromarray(result)


def refine_mask(
    mask: Image.Image,
    rgb: Image.Image,
    *,
    params: RefinementParams = DEFAULT_REFINEMENT,
) -> tuple[Image.Image, Image.Image]:
    """Aplica el pipeline F09 y devuelve (alpha refinado, RGB decontaminado)."""
    if mask.size != rgb.size:
        raise ValueError("mask and rgb size mismatch")
    alpha = np.asarray(mask.convert("L"), dtype=np.uint8).copy()
    alpha = _cleanup_alpha(alpha, params)
    alpha_image = Image.fromarray(alpha)

    if params.erode_px > 0:
        alpha_image = _erode_alpha(
            alpha_image,
            erode_px=params.erode_px,
            strength=params.erode_strength,
            min_local_support=params.erode_min_local_support,
        )
    if params.feather_radius > 0:
        alpha_image = alpha_image.filter(ImageFilter.GaussianBlur(params.feather_radius))
    if params.guided_radius > 0 and params.guided_strength > 0:
        normalized = np.asarray(alpha_image, dtype=np.float32) / 255.0
        filtered = _guided_filter(
            rgb,
            normalized,
            radius=params.guided_radius,
            eps=params.guided_eps,
            strength=params.guided_strength,
            preblur=params.guided_preblur,
        )
        alpha_image = Image.fromarray(
            cast(NDArray[np.uint8], np.asarray(np.round(filtered * 255.0), dtype=np.uint8))
        )

    decontaminated = _decontaminate_rgb(rgb, alpha_image, params)
    return alpha_image, decontaminated
