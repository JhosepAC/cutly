from __future__ import annotations

import numpy as np
import pytest

from app.quality_metrics import (
    boundary_f1,
    edge_band,
    edge_color_mae,
    iou,
    mae,
    normalize_alpha,
    s_measure,
)


def test_normalize_alpha_accepts_uint8_and_float() -> None:
    from_uint8 = normalize_alpha(np.array([0, 127, 255], dtype=np.uint8))
    assert from_uint8[0] == 0.0
    assert from_uint8[1] == pytest.approx(127 / 255)
    assert from_uint8[2] == 1.0

    from_float = normalize_alpha(np.array([0.0, 1.5, 255.0]))
    assert from_float.tolist() == pytest.approx([0.0, 1.5 / 255, 1.0])

    clipped = normalize_alpha(np.array([-1.0, 300.0]))
    assert clipped.tolist() == pytest.approx([0.0, 1.0])


def test_iou_and_mae_on_binary_and_continuous_masks() -> None:
    gt = np.zeros((4, 4), dtype=np.uint8)
    gt[:2, :] = 255
    pred = np.zeros((4, 4), dtype=np.uint8)
    pred[:, :2] = 255

    assert iou(gt, gt) == 1.0
    assert iou(pred, gt) == pytest.approx(4 / 12)
    assert mae(gt, gt) == 0.0
    assert mae(np.zeros((4, 4), dtype=np.uint8), gt) == pytest.approx(0.5)
    assert iou(np.zeros((4, 4), dtype=np.uint8), np.zeros((4, 4), dtype=np.uint8)) == 1.0


def test_boundary_f1_scores_perfect_match_and_penalizes_far_edges() -> None:
    gt = np.zeros((32, 32), dtype=np.uint8)
    gt[6:18, 6:18] = 255
    perfect = boundary_f1(gt, gt)
    assert perfect["boundary_f1"] == pytest.approx(1.0)
    assert perfect["boundary_precision"] == pytest.approx(1.0)
    assert perfect["boundary_recall"] == pytest.approx(1.0)

    far = np.zeros((32, 32), dtype=np.uint8)
    far[22:30, 22:30] = 255
    bad = boundary_f1(far, gt)
    assert bad["boundary_f1"] < 0.1
    assert bad["boundary_precision"] < 0.1
    assert bad["boundary_recall"] < 0.1


def test_s_measure_is_one_for_perfect_mask_and_lower_for_disjoint() -> None:
    gt = np.zeros((32, 32), dtype=float)
    gt[8:24, 8:24] = 1.0
    assert s_measure(gt, gt) == pytest.approx(1.0)
    empty = np.zeros_like(gt)
    assert s_measure(empty, empty) == pytest.approx(1.0)
    inverted = 1.0 - gt
    assert s_measure(inverted, gt) < 0.8


def test_edge_band_and_edge_color_mae_focus_on_transition_pixels() -> None:
    alpha = np.zeros((3, 3), dtype=np.uint8)
    alpha[1, :] = 128
    band = edge_band(alpha)
    assert np.array_equal(band, alpha == 128)

    predicted = np.zeros((3, 3, 3), dtype=np.uint8)
    expected = np.zeros((3, 3, 3), dtype=np.uint8)
    expected[band] = 30
    assert edge_color_mae(predicted, expected, band) == pytest.approx(30 / 255)
    assert edge_color_mae(predicted, expected, np.zeros_like(band)) == 0.0
