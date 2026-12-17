from __future__ import annotations

from dataclasses import replace

import numpy as np
import pytest
from PIL import Image, ImageDraw

from app.alpha_refinement import (
    DEFAULT_REFINEMENT,
    RefinementParams,
    analyze_mask_components,
    refine_mask,
    sanity_check_mask,
)

CLEANUP_ONLY = replace(
    DEFAULT_REFINEMENT,
    erode_strength=0.0,
    feather_radius=0.0,
    guided_strength=0.0,
    despill_strength=0.0,
)

NO_GEOMETRY = replace(
    CLEANUP_ONLY,
    min_component_px=0,
    min_component_fraction=0.0,
    max_hole_px=0,
    max_hole_fraction=0.0,
)


def mask_from(array: np.ndarray) -> Image.Image:
    return Image.fromarray(array.astype(np.uint8))


def solid_rgb(
    size: tuple[int, int] = (32, 32), color: tuple[int, int, int] = (90, 80, 70)
) -> Image.Image:
    return Image.new("RGB", size, color)


def test_analyze_mask_components_uses_eight_connectivity() -> None:
    diagonal = np.zeros((6, 6), dtype=np.uint8)
    diagonal[0, 0] = 255
    diagonal[1, 1] = 255
    assert analyze_mask_components(mask_from(diagonal)) == (1, 2)

    separated = np.zeros((6, 6), dtype=np.uint8)
    separated[0, 0] = 255
    separated[0, 2] = 255
    assert analyze_mask_components(mask_from(separated)) == (2, 1)

    assert analyze_mask_components(mask_from(np.zeros((4, 4), dtype=np.uint8))) == (0, 0)


def test_cleanup_removes_small_components_and_fills_tiny_holes() -> None:
    alpha = np.zeros((64, 64), dtype=np.uint8)
    alpha[10:40, 10:40] = 255
    alpha[55, 55] = 255
    alpha[20, 20] = 0
    params = replace(
        CLEANUP_ONLY,
        min_component_px=4,
        min_component_fraction=0.0,
        max_hole_px=4,
        max_hole_fraction=0.0,
    )
    refined_alpha, refined_rgb = refine_mask(mask_from(alpha), solid_rgb((64, 64)), params=params)
    result = np.asarray(refined_alpha, dtype=np.uint8)

    assert result[55, 55] == 0
    assert result[20, 20] == 255
    assert result[12, 12] == 255
    assert np.array_equal(np.asarray(refined_rgb), np.asarray(solid_rgb((64, 64))))


def test_cleanup_protects_thin_structures_connected_to_main_body() -> None:
    alpha = np.zeros((64, 64), dtype=np.uint8)
    alpha[20:40, 20:40] = 255
    alpha[20, 40:60] = 255
    params = replace(
        CLEANUP_ONLY,
        min_component_px=8,
        min_component_fraction=0.0,
        max_hole_px=0,
        max_hole_fraction=0.0,
    )
    refined_alpha, _ = refine_mask(mask_from(alpha), solid_rgb((64, 64)), params=params)
    result = np.asarray(refined_alpha, dtype=np.uint8)

    assert result[20, 50] == 255
    assert result[30, 30] == 255


def test_cleanup_scales_minimum_component_with_mask_area() -> None:
    alpha = np.zeros((128, 128), dtype=np.uint8)
    alpha[10:14, 10:14] = 255
    alpha[60:62, 60:62] = 255
    params = replace(
        CLEANUP_ONLY,
        min_component_px=1,
        min_component_fraction=0.001,
        max_hole_px=0,
        max_hole_fraction=0.0,
    )
    refined_alpha, _ = refine_mask(mask_from(alpha), solid_rgb((128, 128)), params=params)
    result = np.asarray(refined_alpha, dtype=np.uint8)

    assert result[11, 11] == 255
    assert result[60, 60] == 0


def test_erode_keeps_thin_lines_and_erodes_thick_border() -> None:
    alpha = np.zeros((32, 32), dtype=np.uint8)
    alpha[8:24, 8:24] = 255
    alpha[4, 4:28] = 255
    params = replace(
        NO_GEOMETRY,
        erode_px=1,
        erode_strength=1.0,
        erode_min_local_support=6,
    )
    refined_alpha, _ = refine_mask(mask_from(alpha), solid_rgb(), params=params)
    result = np.asarray(refined_alpha, dtype=np.uint8)

    assert result[8, 16] == 0
    assert result[16, 16] == 255
    assert result[4, 10] == 255


def test_default_refinement_does_not_erode_but_keeps_parameter_available() -> None:
    alpha = np.zeros((32, 32), dtype=np.uint8)
    alpha[8:24, 8:24] = 255
    params = replace(DEFAULT_REFINEMENT, version=DEFAULT_REFINEMENT.version, erode_strength=0.0)
    no_geometry_default = replace(
        params,
        min_component_px=0,
        min_component_fraction=0.0,
        max_hole_px=0,
        max_hole_fraction=0.0,
        feather_radius=0.0,
        guided_strength=0.0,
        despill_strength=0.0,
    )
    refined_alpha, _ = refine_mask(mask_from(alpha), solid_rgb(), params=no_geometry_default)
    result = np.asarray(refined_alpha, dtype=np.uint8)

    assert DEFAULT_REFINEMENT.erode_strength == 0.0
    assert result[8, 16] == 255
    assert np.array_equal(result, alpha)

    eroded_alpha, _ = refine_mask(
        mask_from(alpha),
        solid_rgb(),
        params=replace(no_geometry_default, erode_strength=0.5),
    )
    assert np.asarray(eroded_alpha, dtype=np.uint8)[8, 16] == 128


def test_guided_filter_is_deterministic_and_modifies_only_when_enabled() -> None:
    image = Image.new("RGB", (64, 64), (25, 25, 25))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 31, 63), fill=(25, 25, 25))
    draw.rectangle((32, 0, 63, 63), fill=(220, 220, 220))
    alpha = np.zeros((64, 64), dtype=np.uint8)
    alpha[8:56, 8:40] = 255
    source = mask_from(alpha)

    base_params = replace(
        NO_GEOMETRY,
        guided_radius=2,
        guided_eps=0.01,
        guided_strength=0.8,
        guided_preblur=0.0,
    )
    first, _ = refine_mask(source, image, params=base_params)
    second, _ = refine_mask(source, image, params=base_params)
    disabled, _ = refine_mask(
        source,
        image,
        params=replace(base_params, guided_strength=0.0),
    )
    first_array = np.asarray(first, dtype=np.uint8)
    second_array = np.asarray(second, dtype=np.uint8)
    disabled_array = np.asarray(disabled, dtype=np.uint8)

    assert np.array_equal(first_array, second_array)
    assert not np.array_equal(first_array, disabled_array)
    assert np.array_equal(disabled_array, alpha)
    assert np.all(first_array >= 0)
    assert np.all(first_array <= 255)


def test_despill_reduces_background_color_on_partial_alpha_edge() -> None:
    size = 32
    rgb = np.zeros((size, size, 3), dtype=np.uint8)
    rgb[:, :] = (20, 200, 20)
    rgb[10:22, 10:22] = (220, 40, 40)
    rgb[9, 10:22] = (120, 120, 30)
    rgb[22, 10:22] = (120, 120, 30)
    rgb[10:22, 9] = (120, 120, 30)
    rgb[10:22, 22] = (120, 120, 30)

    alpha = np.zeros((size, size), dtype=np.uint8)
    alpha[10:22, 10:22] = 255
    alpha[9, 10:22] = 128
    alpha[22, 10:22] = 128
    alpha[10:22, 9] = 128
    alpha[10:22, 22] = 128
    params = replace(
        NO_GEOMETRY,
        despill_strength=1.0,
        despill_radius=2.0,
        despill_core_threshold=0.8,
        despill_background_threshold=0.15,
    )
    _, refined_rgb = refine_mask(mask_from(alpha), Image.fromarray(rgb), params=params)
    result = np.asarray(refined_rgb, dtype=np.uint8)

    assert result[9, 15, 1] < 120
    assert result[15, 15, 0] == 220
    assert result[15, 15, 1] == 40
    assert np.array_equal(result[2, 2], rgb[2, 2])


def test_despill_is_skipped_without_opaque_core() -> None:
    rgb = Image.new("RGB", (24, 24), (30, 180, 90))
    alpha = np.full((24, 24), 128, dtype=np.uint8)
    params = replace(NO_GEOMETRY, despill_strength=1.0, despill_radius=4.0)
    _, refined_rgb = refine_mask(mask_from(alpha), rgb, params=params)
    assert np.array_equal(np.asarray(refined_rgb), np.asarray(rgb))


def test_sanity_check_reports_stable_reasons() -> None:
    blank = mask_from(np.zeros((32, 32), dtype=np.uint8))
    full = mask_from(np.full((32, 32), 255, dtype=np.uint8))

    low = sanity_check_mask(
        blank,
        min_coverage=0.005,
        max_coverage=0.99,
        min_significant_fraction=0.0005,
        max_components=128,
    )
    assert (low.ok, low.reason) == (False, "coverage_low")

    high = sanity_check_mask(
        full,
        min_coverage=0.005,
        max_coverage=0.99,
        min_significant_fraction=0.0005,
        max_components=128,
    )
    assert (high.ok, high.reason) == (False, "coverage_high")

    many = np.zeros((32, 32), dtype=np.uint8)
    many[4:8, 4:8] = 255
    many[20:24, 20:24] = 255
    too_many = sanity_check_mask(
        mask_from(many),
        min_coverage=0.005,
        max_coverage=0.99,
        min_significant_fraction=0.0005,
        max_components=1,
    )
    assert (too_many.ok, too_many.reason) == (False, "too_many_components")

    small_fragments = np.zeros((32, 32), dtype=np.uint8)
    small_fragments[4:6, 4:6] = 255
    small_fragments[20:22, 20:22] = 255
    insignificant = sanity_check_mask(
        mask_from(small_fragments),
        min_coverage=0.005,
        max_coverage=0.99,
        min_significant_fraction=0.01,
        max_components=128,
    )
    assert (insignificant.ok, insignificant.reason) == (False, "no_significant_component")

    none = sanity_check_mask(
        blank,
        min_coverage=0.0,
        max_coverage=0.99,
        min_significant_fraction=0.0005,
        max_components=128,
    )
    assert (none.ok, none.reason) == (False, "no_components")

    valid = np.zeros((32, 32), dtype=np.uint8)
    valid[8:24, 8:24] = 255
    ok = sanity_check_mask(
        mask_from(valid),
        min_coverage=0.005,
        max_coverage=0.99,
        min_significant_fraction=0.0005,
        max_components=128,
    )
    assert ok.ok is True
    assert ok.reason is None
    assert ok.components == 1
    assert ok.coverage == pytest.approx(256 / 1024)
    assert ok.largest_component_fraction == pytest.approx(256 / 1024)


def test_refine_mask_rejects_size_mismatch() -> None:
    mask = Image.new("L", (16, 16), 0)
    rgb = Image.new("RGB", (16, 17), (0, 0, 0))
    with pytest.raises(ValueError, match="size mismatch"):
        refine_mask(mask, rgb)


def test_refinement_params_are_frozen_and_versioned() -> None:
    params = DEFAULT_REFINEMENT
    assert params.version == "f09.1"
    with pytest.raises(AttributeError):
        params.version = "other"  # type: ignore[misc]
    custom = RefinementParams(version="custom")
    assert custom.version == "custom"
