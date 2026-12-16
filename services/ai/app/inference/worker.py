"""Proceso worker: carga y warmup del proveedor y bucle de inferencia."""

from __future__ import annotations

import importlib
import logging
import os
from typing import Any

import psutil

from app.errors import ProviderOutOfMemoryError
from app.inference.types import WorkerConfig
from app.logging_config import configure_logging, log_event

logger = logging.getLogger("cutly_ai.worker")


def _rss_bytes() -> int:
    try:
        return int(psutil.Process().memory_info().rss)
    except Exception:
        return 0


def _send(output_queue: Any, message: dict[str, Any]) -> None:
    output_queue.put(message)


def worker_main(
    factory_spec: str,
    config: WorkerConfig,
    input_queue: Any,
    output_queue: Any,
) -> None:
    configure_logging(config.log_level)
    try:
        module_name, _, function_name = factory_spec.partition(":")
        module = importlib.import_module(module_name)
        factory = getattr(module, function_name)
        provider = factory(config)
        provider.load()
        provider.warmup()
    except Exception as exc:
        log_event(
            logger,
            "worker_unavailable",
            level=logging.ERROR,
            errorType=type(exc).__name__,
            error=str(exc)[:200],
        )
        _send(
            output_queue,
            {
                "type": "fatal",
                "error": type(exc).__name__,
                "detail": str(exc)[:200],
            },
        )
        output_queue.close()
        output_queue.join_thread()
        return

    _send(
        output_queue,
        {
            "type": "ready",
            "model": provider.model_name,
            "model_version": provider.model_version,
            "pid": os.getpid(),
            "rss_bytes": _rss_bytes(),
        },
    )

    jobs = 0
    try:
        while True:
            try:
                item = input_queue.get()
            except (EOFError, OSError, KeyboardInterrupt):
                break
            if item is None:
                break
            jobs += 1
            request_id = item["id"]
            recycle = jobs >= config.worker_max_jobs
            try:
                result = provider.remove_background(
                    item["image_png"],
                    refine=bool(item["refine"]),
                )
                message: dict[str, Any] = {
                    "type": "result",
                    "id": request_id,
                    "ok": True,
                    "mask_png": result.mask_png,
                    "model": result.model,
                    "model_version": result.model_version,
                    "provider_refined": result.refined,
                    "rss_bytes": _rss_bytes(),
                    "recycle": recycle,
                }
            except (ProviderOutOfMemoryError, MemoryError):
                message = {
                    "type": "result",
                    "id": request_id,
                    "ok": False,
                    "error": "oom",
                    "rss_bytes": _rss_bytes(),
                    "recycle": True,
                }
                recycle = True
            except Exception as exc:
                message = {
                    "type": "result",
                    "id": request_id,
                    "ok": False,
                    "error": "provider_error",
                    "error_type": type(exc).__name__,
                    "rss_bytes": _rss_bytes(),
                    "recycle": recycle,
                }
            _send(output_queue, message)
            if recycle:
                break
    finally:
        output_queue.close()
        output_queue.join_thread()
