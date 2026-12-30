#!/usr/bin/env python3
"""Prueba de carga y soak reproducible para el servicio de IA (F14).

Modos:
- En proceso (por defecto): monta la app FastAPI real con `InlineRunner` y un
  proveedor determinista con latencia simulada. No requiere red ni modelo ONNX.
  Ejecuta 50 peticiones concurrentes y `--cycles` ciclos de soak.
- Contra un servicio vivo (`--url`): usa HTTP real con Bearer token. Mide
  latencias y errores; el RSS se lee de `/metrics` si está disponible.

Criterios de salida (por defecto):
- 0 respuestas 5xx inesperadas; `503 RESOURCE_EXHAUSTED` con `Retry-After` se
  considera rechazo controlado por saturación (backpressure), no fallo.
- Crecimiento de RSS entre el inicio y el final del soak por debajo de
  `--max-rss-growth-mb`.
- p95 de las peticiones exitosas por debajo de `--max-p95-ms` (si se indica).
"""

from __future__ import annotations

import argparse
import asyncio
import io
import json
import os
import statistics
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
AI_DIR = ROOT / "services" / "ai"
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

import httpx  # noqa: E402
import psutil  # noqa: E402
from PIL import Image  # noqa: E402

from app.config import Settings  # noqa: E402
from app.inference.types import ProviderResult  # noqa: E402
from app.main import create_app  # noqa: E402
from app.providers.base import BackgroundRemovalProvider  # noqa: E402
from app.providers.fake import make_mask_png  # noqa: E402

ENDPOINT = "/v1/remove-background"
TEST_TOKEN = "load-test-token-0123456789abcdef"  # noqa: S105 - token local de prueba


class LatencyProvider(BackgroundRemovalProvider):
    """Proveedor determinista con latencia configurable para el modo en proceso."""

    def __init__(self, delay_seconds: float) -> None:
        self.delay_seconds = max(0.0, delay_seconds)
        self.model_name = "isnet-general-use"
        self.model_version = "0" * 16
        self._loaded = False

    def load(self) -> None:
        self._loaded = True

    def warmup(self) -> None:
        if not self._loaded:
            raise RuntimeError("not loaded")

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        if self.delay_seconds:
            time.sleep(self.delay_seconds)
        with Image.open(io.BytesIO(image_png)) as image:
            size = image.size
        return ProviderResult(
            mask_png=make_mask_png(size),
            model=self.model_name,
            model_version=self.model_version,
            refined=refine,
        )


def make_payload(width: int, height: int) -> bytes:
    image = Image.new("RGB", (width, height), (180, 120, 90))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, round((len(ordered) - 1) * fraction)))
    return ordered[index]


def rss_mb() -> float:
    return psutil.Process().memory_info().rss / (1024 * 1024)


def parse_metrics(text: str) -> dict[str, float]:
    values: dict[str, float] = {}
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        try:
            key, raw_value = line.rsplit(" ", 1)
            values[key] = float(raw_value)
        except ValueError:
            continue
    return values


def classify_response(response: httpx.Response) -> str:
    if response.status_code == 200:
        return "success"
    if response.status_code == 503:
        try:
            body = response.json()
        except Exception:
            body = {}
        if body.get("code") == "RESOURCE_EXHAUSTED" and response.headers.get("retry-after"):
            return "controlled_rejection"
    if response.status_code >= 500:
        return "unexpected_5xx"
    return "other_error"


async def run_in_process(args: argparse.Namespace) -> dict[str, Any]:
    settings = Settings(
        _env_file=None,
        environment="test",
        provider="fake",
        service_token=TEST_TOKEN,
        concurrency_slots=args.slots,
        queue_max_wait_seconds=args.queue_wait,
        queue_max_size=args.queue_size,
        inference_timeout_seconds=args.inference_timeout,
        startup_timeout_seconds=10.0,
    )
    app = create_app(settings, provider=LatencyProvider(args.delay))
    await app.state.runner.start()
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(
            transport=transport,
            base_url="http://load.invalid",
            timeout=httpx.Timeout(args.timeout),
        ) as client:
            return await execute(
                client,
                args,
                token=TEST_TOKEN,
                rss_probe=rss_mb,
                metrics_url="/metrics",
            )
    finally:
        await app.state.runner.stop()


async def run_http(args: argparse.Namespace) -> dict[str, Any]:
    token = args.token or os.environ.get("AI_SERVICE_TOKEN") or TEST_TOKEN
    async with httpx.AsyncClient(
        base_url=args.url.rstrip("/"),
        timeout=httpx.Timeout(args.timeout),
    ) as client:
        return await execute(
            client,
            args,
            token=token,
            rss_probe=None,
            metrics_url="/metrics",
        )


async def execute(
    client: httpx.AsyncClient,
    args: argparse.Namespace,
    *,
    token: str,
    rss_probe: Any,
    metrics_url: str,
) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {token}"}
    payload = make_payload(args.width, args.height)
    data = {"refine": "off"}

    async def one_request() -> tuple[httpx.Response, float]:
        started = time.perf_counter()
        response = await client.post(
            ENDPOINT,
            headers=headers,
            files={"image": ("load.png", payload, "image/png")},
            data=data,
        )
        return response, time.perf_counter() - started

    before_rss = rss_probe() if rss_probe else await live_rss(client, token, metrics_url)

    # 1) Ráfaga concurrente (50 por defecto).
    started = time.perf_counter()
    responses = await asyncio.gather(*(one_request() for _ in range(args.concurrency)))
    burst_seconds = time.perf_counter() - started
    categories = Counter(classify_response(response) for response, _ in responses)
    successes = [
        elapsed for response, elapsed in responses if classify_response(response) == "success"
    ]
    statuses = Counter(str(response.status_code) for response, _ in responses)

    # 2) Soak secuencial de ciclos.
    soak_latencies: list[float] = []
    soak_categories: Counter[str] = Counter()
    soak_rss: list[float] = []
    soak_started = time.perf_counter()
    for cycle in range(args.cycles):
        response, elapsed = await one_request()
        soak_latencies.append(elapsed)
        soak_categories[classify_response(response)] += 1
        if rss_probe and (cycle + 1) % max(1, args.cycles // 10 or 1) == 0:
            soak_rss.append(round(rss_probe(), 3))
    soak_seconds = time.perf_counter() - soak_started

    after_rss = rss_probe() if rss_probe else await live_rss(client, token, metrics_url)
    rss_growth = None
    if before_rss is not None and after_rss is not None:
        rss_growth = round(after_rss - before_rss, 3)

    metrics: dict[str, float] = {}
    try:
        metrics_response = await client.get(metrics_url, headers=headers)
        if metrics_response.status_code == 200:
            metrics = parse_metrics(metrics_response.text)
    except Exception:
        metrics = {}

    total_requests = args.concurrency + args.cycles
    unexpected = categories["unexpected_5xx"] + soak_categories["unexpected_5xx"]
    other = categories["other_error"] + soak_categories["other_error"]
    unexpected_rate = unexpected / total_requests if total_requests else 0.0
    failures: list[str] = []
    if unexpected_rate > args.max_unexpected_5xx_rate:
        failures.append(
            f"5xx inesperados {unexpected}/{total_requests} "
            f"({unexpected_rate:.2%} > {args.max_unexpected_5xx_rate:.2%})"
        )
    if other:
        failures.append(f"errores no esperados: {other}")
    if categories["success"] == 0:
        failures.append("ninguna petición de la ráfaga fue exitosa")
    if rss_growth is not None and rss_growth > args.max_rss_growth_mb:
        failures.append(f"crecimiento de RSS {rss_growth:.1f} MB > {args.max_rss_growth_mb} MB")
    burst_p95_ms = percentile(successes, 0.95) * 1000
    if args.max_p95_ms and burst_p95_ms > args.max_p95_ms:
        failures.append(f"p95 de ráfaga {burst_p95_ms:.0f} ms > {args.max_p95_ms} ms")
    if soak_categories["success"] != args.cycles:
        failures.append(
            f"soak con fallos: {dict(soak_categories)} (se esperaban {args.cycles} éxitos)"
        )

    summary: dict[str, Any] = {
        "mode": "in-process" if rss_probe else "http",
        "config": {
            "concurrency": args.concurrency,
            "cycles": args.cycles,
            "slots": args.slots,
            "queue_max_size": args.queue_size,
            "queue_max_wait_seconds": args.queue_wait,
            "delay_seconds": args.delay,
            "payload": [args.width, args.height],
        },
        "burst": {
            "requests": args.concurrency,
            "duration_seconds": round(burst_seconds, 3),
            "categories": dict(categories),
            "statuses": dict(statuses),
            "success_p50_ms": round(statistics.median(successes) * 1000, 1) if successes else None,
            "success_p95_ms": round(burst_p95_ms, 1),
            "success_max_ms": round(max(successes) * 1000, 1) if successes else None,
        },
        "soak": {
            "cycles": args.cycles,
            "duration_seconds": round(soak_seconds, 3),
            "categories": dict(soak_categories),
            "p50_ms": round(statistics.median(soak_latencies) * 1000, 1),
            "p95_ms": round(percentile(soak_latencies, 0.95) * 1000, 1),
            "rss_samples_mb": soak_rss,
        },
        "memory": {
            "rss_before_mb": round(before_rss, 3) if before_rss is not None else None,
            "rss_after_mb": round(after_rss, 3) if after_rss is not None else None,
            "rss_growth_mb": rss_growth,
        },
        "metrics": {
            "queue_rejections_full": metrics.get(
                'cutly_ai_queue_rejections_total{reason="full"}', 0.0
            ),
            "queue_rejections_timeout": metrics.get(
                'cutly_ai_queue_rejections_total{reason="timeout"}', 0.0
            ),
            "queue_wait_count": metrics.get("cutly_ai_queue_wait_seconds_count", 0.0),
            "worker_restarts_crash": metrics.get(
                'cutly_ai_worker_restarts_total{reason="crash"}', 0.0
            ),
            "worker_restarts_timeout": metrics.get(
                'cutly_ai_worker_restarts_total{reason="timeout"}', 0.0
            ),
        },
        "failures": failures,
        "passed": not failures,
    }
    return summary


async def live_rss(
    client: httpx.AsyncClient,
    token: str,
    metrics_url: str,
) -> float | None:
    try:
        response = await client.get(metrics_url, headers={"Authorization": f"Bearer {token}"})
        if response.status_code != 200:
            return None
        metrics = parse_metrics(response.text)
        total = metrics.get("cutly_ai_process_rss_bytes", 0.0) + metrics.get(
            "cutly_ai_worker_rss_bytes", 0.0
        )
        return total / (1024 * 1024) if total else None
    except Exception:
        return None


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="URL base de un servicio IA vivo (omite modo en proceso)")
    parser.add_argument("--token", help="Bearer token para modo --url")
    parser.add_argument("--concurrency", type=int, default=50)
    parser.add_argument("--cycles", type=int, default=100)
    parser.add_argument("--slots", type=int, default=1)
    parser.add_argument("--queue-size", type=int, default=8)
    parser.add_argument("--queue-wait", type=float, default=2.0)
    parser.add_argument("--delay", type=float, default=0.02, help="Latencia simulada (s)")
    parser.add_argument("--inference-timeout", type=float, default=30.0)
    parser.add_argument("--timeout", type=float, default=60.0)
    parser.add_argument("--width", type=int, default=256)
    parser.add_argument("--height", type=int, default=256)
    parser.add_argument("--max-rss-growth-mb", type=float, default=32.0)
    parser.add_argument("--max-p95-ms", type=float, default=0.0)
    parser.add_argument("--max-unexpected-5xx-rate", type=float, default=0.0)
    parser.add_argument("--json-out", help="Ruta para guardar el resumen JSON")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.concurrency < 1 or args.cycles < 1:
        raise SystemExit("--concurrency y --cycles deben ser >= 1")
    summary = asyncio.run(run_http(args)) if args.url else asyncio.run(run_in_process(args))
    text = json.dumps(summary, ensure_ascii=False, indent=2)
    if args.json_out:
        Path(args.json_out).write_text(text + "\n", encoding="utf-8")
    print(text)
    if not summary["passed"]:
        for failure in summary["failures"]:
            print(f"FAIL: {failure}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
