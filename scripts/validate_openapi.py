#!/usr/bin/env python3
"""Validate the versioned OpenAPI contracts against OpenAPI 3.1."""

from __future__ import annotations

import sys
from pathlib import Path

import yaml
from openapi_spec_validator import validate

ROOT = Path(__file__).resolve().parents[1]
SPECS = (
    ROOT / "openapi" / "cutly-api.v1.yaml",
    ROOT / "openapi" / "cutly-ai.v1.yaml",
)


def main() -> int:
    failed = False

    for path in SPECS:
        relative = path.relative_to(ROOT)
        try:
            with path.open(encoding="utf-8") as handle:
                spec = yaml.safe_load(handle)
            validate(spec)
        except Exception as exc:  # noqa: BLE001 - report and keep checking
            failed = True
            print(f"FAIL {relative}: {exc}")
        else:
            paths = len(spec.get("paths", {}))
            schemas = len(spec.get("components", {}).get("schemas", {}))
            print(f"OK {relative}: {paths} paths, {schemas} schemas")

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
