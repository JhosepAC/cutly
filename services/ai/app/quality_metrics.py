"""Métricas de calidad de máscaras alpha (F09: IoU, boundary F1, S-measure).

Funciones puras sobre arrays normalizados o uint8. No dependen de scipy ni de
los scripts de benchmark para poder usarse en tests y en el servicio.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike, NDArray
from PIL import Image, ImageChops, ImageFilter

_EPSILON = 1e-8


def normalize_alpha(alpha: ArrayLike) -> NDArray[np.float32]:
    """Convierte una máscara uint8 [0..255] o float [0..1] a float32 [0..1]."""
    array = np.asarray(alpha)
    if array.dtype == np.uint8:
        return np.asarray(array.astype(np.float32) / 255.0, dtype=np.float32)
    float_array = np.asarray(array, dtype=np.float32)
    if float_array.size and float(float_array.max()) > 1.0:
        float_array = float_array / 255.0
    return np.asarray(np.clip(float_array, 0.0, 1.0), dtype=np.float32)


def iou(pred: ArrayLike, gt: ArrayLike, *, threshold: float = 0.5) -> float:
    """IoU de las máscaras binarias al umbral dado."""
    pred_bin = normalize_alpha(pred) >= threshold
    gt_bin = normalize_alpha(gt) >= threshold
    union = np.logical_or(pred_bin, gt_bin).sum()
    if union == 0:
        return 1.0
    intersection = np.logical_and(pred_bin, gt_bin).sum()
    return float(intersection / union)


def mae(pred: ArrayLike, gt: ArrayLike) -> float:
    """Error absoluto medio del alpha continuo, 0 (perfecto) .. 1."""
    return float(np.mean(np.abs(normalize_alpha(pred) - normalize_alpha(gt))))


def boundary_f1(
    pred: ArrayLike,
    gt: ArrayLike,
    *,
    tolerance: int = 2,
    threshold: float = 0.5,
) -> dict[str, float]:
    """Boundary F1 con tolerancia en píxeles (protocolo de F01)."""
    pred_arr = normalize_alpha(pred)
    gt_arr = normalize_alpha(gt)

    def edge_map(array: NDArray[np.float32]) -> NDArray[np.bool_]:
        binary = ((array >= threshold).astype(np.uint8) * 255).reshape(array.shape)
        image = Image.fromarray(binary)
        eroded = image.filter(ImageFilter.MinFilter(3))
        edge = ImageChops.difference(image, eroded)
        if tolerance > 0:
            edge = edge.filter(ImageFilter.MaxFilter(2 * tolerance + 1))
        return np.asarray(edge) > 0

    pred_edge = edge_map(pred_arr)
    gt_edge = edge_map(gt_arr)
    pred_count = int(pred_edge.sum())
    gt_count = int(gt_edge.sum())
    hit = int(np.logical_and(pred_edge, gt_edge).sum())
    precision = float(hit / pred_count) if pred_count else 1.0
    recall = float(hit / gt_count) if gt_count else 1.0
    score = 2.0 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0
    return {
        "boundary_f1": float(score),
        "boundary_precision": precision,
        "boundary_recall": recall,
    }


def _ssim_block(pred: NDArray[np.float64], gt: NDArray[np.float64]) -> float:
    size = int(pred.size)
    if size == 0:
        return 0.0
    pred_mean = float(pred.mean())
    gt_mean = float(gt.mean())
    denominator = max(size - 1, 1) + _EPSILON
    sigma_pred = float(np.sum((pred - pred_mean) ** 2) / denominator)
    sigma_gt = float(np.sum((gt - gt_mean) ** 2) / denominator)
    sigma_cross = float(np.sum((pred - pred_mean) * (gt - gt_mean)) / denominator)
    alpha = 4.0 * pred_mean * gt_mean * sigma_cross
    beta = (pred_mean**2 + gt_mean**2) * (sigma_pred + sigma_gt)
    if alpha != 0:
        return float(alpha / (beta + _EPSILON))
    if beta == 0:
        return 1.0
    return 0.0


def _object_score(values: NDArray[np.float64]) -> float:
    if values.size == 0:
        return 0.0
    mean = float(values.mean())
    std = float(values.std(ddof=1)) if values.size > 1 else 0.0
    return float(2.0 * mean / (mean**2 + 1.0 + std + _EPSILON))


def s_measure(pred: ArrayLike, gt: ArrayLike, *, alpha: float = 0.5) -> float:
    """Structure-measure (Fan et al., 2017) con GT binarizada a 0,5."""
    pred_arr = normalize_alpha(pred).astype(np.float64)
    gt_bin = normalize_alpha(gt) >= 0.5
    gt_mean = float(gt_bin.mean())
    if gt_mean == 0.0:
        return float(1.0 - pred_arr.mean())
    if gt_mean == 1.0:
        return float(pred_arr.mean())
    gt_float = gt_bin.astype(np.float64)

    fg_obj = _object_score(pred_arr[gt_bin])
    bg_obj = _object_score((1.0 - pred_arr)[~gt_bin])
    s_object = gt_mean * fg_obj + (1.0 - gt_mean) * bg_obj

    height, width = gt_bin.shape
    foreground = np.argwhere(gt_bin)
    if foreground.size:
        center_y, center_x = foreground.mean(axis=0).round().astype(int)
        center_y += 1
        center_x += 1
    else:
        center_y, center_x = height // 2, width // 2
    center_y = int(np.clip(center_y, 0, height))
    center_x = int(np.clip(center_x, 0, width))
    area = float(height * width)
    blocks = [
        (pred_arr[:center_y, :center_x], gt_float[:center_y, :center_x], center_y * center_x),
        (
            pred_arr[:center_y, center_x:],
            gt_float[:center_y, center_x:],
            center_y * (width - center_x),
        ),
        (
            pred_arr[center_y:, :center_x],
            gt_float[center_y:, :center_x],
            (height - center_y) * center_x,
        ),
        (
            pred_arr[center_y:, center_x:],
            gt_float[center_y:, center_x:],
            (height - center_y) * (width - center_x),
        ),
    ]
    s_region = sum(
        (weight / area) * _ssim_block(pred_block, gt_block)
        for pred_block, gt_block, weight in blocks
    )
    score = alpha * s_object + (1.0 - alpha) * s_region
    return float(max(0.0, min(1.0, score)))


def edge_band(gt: ArrayLike, *, low: float = 0.02, high: float = 0.98) -> NDArray[np.bool_]:
    """Píxeles de transición del alpha de ground truth."""
    gt_arr = normalize_alpha(gt)
    return (gt_arr > low) & (gt_arr < high)


def edge_color_mae(
    pred_composite: ArrayLike,
    gt_composite: ArrayLike,
    edge_mask: NDArray[np.bool_],
) -> float:
    """Error RGB medio en la banda de borde (proxy de halo/despill)."""
    if not edge_mask.any():
        return 0.0
    pred_arr = np.asarray(pred_composite, dtype=np.float32)
    gt_arr = np.asarray(gt_composite, dtype=np.float32)
    difference = np.abs(pred_arr - gt_arr)[edge_mask]
    return float(difference.mean() / 255.0)
