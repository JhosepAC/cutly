#!/usr/bin/env python3
"""Aggregate blind-review ratings and evaluate the F01 human gate.

The review page exports one JSON file per evaluator. This script merges them,
computes per-model means, per-image wins and the acceptance gate:

- at least ``--min-evaluators`` distinct evaluators
- the recommended model reaches ``--min-mean`` (default 3.5/5)
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path


def load_document(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("benchmark") != "F01":
        raise ValueError(f"{path}: benchmark distinto de F01")
    if not data.get("evaluator"):
        raise ValueError(f"{path}: falta el nombre del evaluador")
    if data.get("scale") != "1-5":
        raise ValueError(f"{path}: escala distinta de 1-5")
    if not data.get("images"):
        raise ValueError(f"{path}: no contiene imágenes")
    return data


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser()
    parser.add_argument("--ratings", required=True, nargs="+", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--min-evaluators", type=int, default=2)
    parser.add_argument("--min-mean", type=float, default=3.5)
    parser.add_argument("--recommended", default="isnet-general-use")
    args = parser.parse_args()

    documents = [load_document(path) for path in args.ratings]
    names = [doc["evaluator"].strip() for doc in documents]
    if len(set(names)) != len(names):
        raise SystemExit(
            "Hay evaluadores repetidos. Usa un nombre o alias distinto por persona."
        )

    models: set[str] = set()
    for doc in documents:
        models.update(doc.get("models") or [])
        for image in doc["images"]:
            models.update(image.get("ratings", {}).keys())
    models = sorted(models)

    scores: dict[str, list[int]] = defaultdict(list)
    per_evaluator: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    per_image: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    warnings: list[str] = []
    evaluator_complete: dict[str, bool] = {}
    image_sets: dict[str, set[str]] = {}

    for doc in documents:
        evaluator = doc["evaluator"].strip()
        expected = doc.get("models") or models
        complete = True
        image_sets[evaluator] = set()
        for image in doc["images"]:
            image_id = str(image.get("id"))
            image_sets[evaluator].add(image_id)
            ratings = image.get("ratings") or {}
            if any(ratings.get(model) is None for model in expected):
                complete = False
            for model in models:
                value = ratings.get(model)
                if value is None:
                    continue
                if not isinstance(value, int) or not 1 <= value <= 5:
                    warnings.append(
                        f"{evaluator}/{image.get('id')}/{model}: valor inválido {value!r}"
                    )
                    continue
                scores[model].append(value)
                per_evaluator[model][evaluator].append(value)
                per_image[image_id][model].append(value)
        evaluator_complete[evaluator] = complete

    model_stats = {}
    for model in models:
        values = scores[model]
        model_stats[model] = {
            "count": len(values),
            "mean": round(statistics.fmean(values), 3) if values else None,
            "median": round(statistics.median(values), 3) if values else None,
            "per_evaluator": {
                evaluator: {
                    "count": len(items),
                    "mean": round(statistics.fmean(items), 3) if items else None,
                }
                for evaluator, items in sorted(per_evaluator[model].items())
            },
        }

    wins: dict[str, float] = {model: 0.0 for model in models}
    for image_id, by_model in per_image.items():
        means = {
            model: statistics.fmean(values)
            for model, values in by_model.items()
            if values
        }
        if not means:
            continue
        best = max(means.values())
        winners = [model for model, mean in means.items() if mean == best]
        for model in winners:
            wins[model] += 1 / len(winners)

    recommended = args.recommended
    recommended_mean = model_stats.get(recommended, {}).get("mean")
    reasons = []
    if len(documents) < args.min_evaluators:
        reasons.append(
            f"evaluadores {len(documents)} < {args.min_evaluators}"
        )
    reference = next(iter(image_sets.values()), set())
    for evaluator, ids in sorted(image_sets.items()):
        if ids != reference:
            reasons.append(
                f"{evaluator} evaluó un conjunto de imágenes distinto "
                f"({len(ids)} vs {len(reference)})"
            )
    for evaluator, complete in sorted(evaluator_complete.items()):
        if not complete:
            reasons.append(f"{evaluator} no puntuó todas las imágenes")
    if recommended_mean is None:
        reasons.append(f"sin puntuaciones para {recommended}")
    elif recommended_mean < args.min_mean:
        reasons.append(
            f"media de {recommended} {recommended_mean:.2f} < {args.min_mean:.2f}"
        )
    if warnings:
        reasons.append(f"{len(warnings)} avisos de datos")

    gate = {
        "recommended": recommended,
        "min_mean": args.min_mean,
        "min_evaluators": args.min_evaluators,
        "evaluator_count": len(documents),
        "recommended_mean": recommended_mean,
        "images_per_evaluator": {
            evaluator: len(ids) for evaluator, ids in sorted(image_sets.items())
        },
        "passed": not reasons,
        "reasons": reasons,
    }

    result = {
        "benchmark": "F01",
        "generated": date.today().isoformat(),
        "evaluators": names,
        "evaluator_count": len(documents),
        "image_count": len(reference),
        "models": model_stats,
        "wins": {model: round(value, 2) for model, value in wins.items()},
        "evaluator_complete": evaluator_complete,
        "warnings": warnings,
        "gate": gate,
    }

    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"Evaluadores: {len(documents)} ({', '.join(names)})")
    print(f"Imágenes: {len(reference)}")
    print()
    print(f"{'Modelo':<24} {'n':>4} {'media':>6} {'mediana':>8} {'victorias':>10}")
    for model in models:
        stats = model_stats[model]
        mean = "—" if stats["mean"] is None else f"{stats['mean']:.2f}"
        median = "—" if stats["median"] is None else f"{stats['median']:.2f}"
        print(f"{model:<24} {stats['count']:>4} {mean:>6} {median:>8} {wins[model]:>10.2f}")
    print()
    status = "PASA" if gate["passed"] else "NO PASA"
    print(f"Gate humano: {status}")
    if reasons:
        for reason in reasons:
            print(f"  - {reason}")
    if warnings:
        for warning in warnings[:10]:
            print(f"  aviso: {warning}")
    if args.out:
        print(f"\nwrote {args.out}")


if __name__ == "__main__":
    main()
