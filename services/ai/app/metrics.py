"""Métricas Prometheus en texto plano, sin datos de imagen ni usuario."""

from __future__ import annotations

import threading
from collections import defaultdict
from typing import TYPE_CHECKING

import psutil

if TYPE_CHECKING:
    from app.inference.runner import InferenceRunner

DURATION_BUCKETS: tuple[float, ...] = (
    0.05,
    0.1,
    0.25,
    0.5,
    1.0,
    2.0,
    3.0,
    5.0,
    8.0,
    15.0,
    30.0,
    60.0,
)


def process_rss_bytes() -> int:
    try:
        return int(psutil.Process().memory_info().rss)
    except Exception:
        return 0


class Metrics:
    """Contadores e histogramas acotados por cardinalidad."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._requests: dict[tuple[str, str, str], int] = defaultdict(int)
        self._restarts: dict[str, int] = defaultdict(int)
        self._queue_rejections: dict[str, int] = defaultdict(int)
        self._request_durations = _Histogram()
        self._inference_durations = _Histogram()
        self._queue_wait_durations = _Histogram()

    def record_request(self, status: int, code: str, duration_seconds: float) -> None:
        outcome = "success" if 200 <= status < 300 else "error"
        with self._lock:
            self._requests[(str(status), code, outcome)] += 1
            self._request_durations.observe(duration_seconds)

    def record_inference(self, duration_seconds: float) -> None:
        with self._lock:
            self._inference_durations.observe(duration_seconds)

    def record_restart(self, reason: str) -> None:
        with self._lock:
            self._restarts[reason] += 1

    def record_queue_wait(self, duration_seconds: float) -> None:
        with self._lock:
            self._queue_wait_durations.observe(duration_seconds)

    def record_queue_rejection(self, reason: str) -> None:
        with self._lock:
            self._queue_rejections[reason] += 1

    def render(
        self,
        *,
        runner: InferenceRunner | None,
        process_rss_bytes: int | None = None,
    ) -> str:
        lines: list[str] = []
        with self._lock:
            lines.append("# HELP cutly_ai_requests_total Peticiones de inferencia por estado.")
            lines.append("# TYPE cutly_ai_requests_total counter")
            for (status, code, outcome), count in sorted(self._requests.items()):
                lines.append(
                    "cutly_ai_requests_total"
                    f'{{status="{status}",code="{code}",outcome="{outcome}"}} {count}'
                )

            lines.extend(self._request_durations.render("cutly_ai_request_duration_seconds"))
            lines.extend(self._inference_durations.render("cutly_ai_inference_duration_seconds"))
            lines.extend(self._queue_wait_durations.render("cutly_ai_queue_wait_seconds"))

            lines.append("# HELP cutly_ai_worker_restarts_total Reinicios de workers.")
            lines.append("# TYPE cutly_ai_worker_restarts_total counter")
            for reason, count in sorted(self._restarts.items()):
                lines.append(f'cutly_ai_worker_restarts_total{{reason="{reason}"}} {count}')

            lines.append(
                "# HELP cutly_ai_queue_rejections_total Peticiones rechazadas por saturación."
            )
            lines.append("# TYPE cutly_ai_queue_rejections_total counter")
            for reason, count in sorted(self._queue_rejections.items()):
                lines.append(f'cutly_ai_queue_rejections_total{{reason="{reason}"}} {count}')

        capacity = runner.capacity if runner else 0
        in_flight = runner.in_flight if runner else 0
        queue_waiting = runner.queue_waiting if runner else 0
        ready = 1 if runner and runner.ready else 0
        worker_rss = runner.worker_rss_bytes if runner else 0

        lines.append("# HELP cutly_ai_capacity Slots de inferencia configurados.")
        lines.append("# TYPE cutly_ai_capacity gauge")
        lines.append(f"cutly_ai_capacity {capacity}")
        lines.append("# HELP cutly_ai_in_flight Inferencias en curso.")
        lines.append("# TYPE cutly_ai_in_flight gauge")
        lines.append(f"cutly_ai_in_flight {in_flight}")
        lines.append("# HELP cutly_ai_queue_waiting Peticiones esperando un slot libre.")
        lines.append("# TYPE cutly_ai_queue_waiting gauge")
        lines.append(f"cutly_ai_queue_waiting {queue_waiting}")
        lines.append("# HELP cutly_ai_model_ready Modelo cargado y listo (1) o no (0).")
        lines.append("# TYPE cutly_ai_model_ready gauge")
        lines.append(f"cutly_ai_model_ready {ready}")
        lines.append("# HELP cutly_ai_worker_rss_bytes RSS agregado de workers.")
        lines.append("# TYPE cutly_ai_worker_rss_bytes gauge")
        lines.append(f"cutly_ai_worker_rss_bytes {worker_rss}")
        if process_rss_bytes is not None:
            lines.append("# HELP cutly_ai_process_rss_bytes RSS del proceso principal.")
            lines.append("# TYPE cutly_ai_process_rss_bytes gauge")
            lines.append(f"cutly_ai_process_rss_bytes {process_rss_bytes}")

        return "\n".join(lines) + "\n"


class _Histogram:
    def __init__(self) -> None:
        self._buckets: list[int] = [0] * len(DURATION_BUCKETS)
        self._count = 0
        self._sum = 0.0

    def observe(self, value: float) -> None:
        safe = max(0.0, value)
        self._count += 1
        self._sum += safe
        for index, upper in enumerate(DURATION_BUCKETS):
            if safe <= upper:
                self._buckets[index] += 1

    def render(self, name: str) -> list[str]:
        lines = [
            f"# HELP {name} Latencia en segundos.",
            f"# TYPE {name} histogram",
        ]
        for upper, bucket_count in zip(DURATION_BUCKETS, self._buckets, strict=True):
            lines.append(f'{name}_bucket{{le="{upper:g}"}} {bucket_count}')
        lines.append(f'{name}_bucket{{le="+Inf"}} {self._count}')
        lines.append(f"{name}_sum {self._sum:.6f}")
        lines.append(f"{name}_count {self._count}")
        return lines
