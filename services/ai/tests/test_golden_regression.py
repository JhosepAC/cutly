from __future__ import annotations

from benchmarks.f09.evaluate_golden import (
    GOLDEN_DIR,
    run_golden,
)
from benchmarks.f09.golden_cases import GENERATOR_VERSION


def test_golden_regression_matches_references_and_baseline() -> None:
    assert (GOLDEN_DIR / "baseline.json").is_file()
    summary, ok = run_golden()

    assert ok is True
    assert summary["cases"] == 24
    assert summary["generator_version"] == GENERATOR_VERSION
    assert summary["refinement_version"] == "f09.1"
    assert summary["after"]["boundary_f1"] >= summary["before"]["boundary_f1"]
    assert summary["after"]["edge_color_mae"] < summary["before"]["edge_color_mae"]
    assert all(row["image_diff"]["mean_abs_diff"] == 0.0 for row in summary["rows"])
