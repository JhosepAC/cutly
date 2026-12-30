from __future__ import annotations

import asyncio
import io
from collections.abc import Callable
from typing import Any

import pytest
from PIL import Image

from app.errors import (
    ConcurrencyLimitError,
    InferenceTimeoutError,
    OutOfMemoryInferenceError,
    ProviderError,
    ProviderUnavailableError,
    WorkerCrashedError,
)
from app.inference.runner import InlineRunner, ProcessInferenceRunner
from app.inference.types import InferenceRequest, InferenceResult, WorkerConfig, stable_version
from app.metrics import Metrics
from tests.fakes import (
    BlockingProvider,
    BrokenProvider,
    MemoryErrorProvider,
    OkProvider,
    OomProvider,
    SlowProvider,
    UnavailableProvider,
    WarmupFailProvider,
)
from tests.helpers import make_png, make_settings

FACTORY_SPEC = "tests.fakes:create_test_provider"


def request_bytes(size: tuple[int, int] = (96, 80)) -> InferenceRequest:
    return InferenceRequest(
        image_png=make_png(*size),
        max_edge=512,
        refine=False,
        model="isnet-general-use",
    )


def runner_config(provider: str = "test-ok", **overrides: Any) -> WorkerConfig:
    values: dict[str, Any] = {
        "provider": provider,
        "model_name": "isnet-general-use",
        "model_sha256": "a" * 64,
        "rembg_home": ".",
        "onnx_threads": 1,
        "log_level": "WARNING",
        "worker_max_jobs": 100,
    }
    values.update(overrides)
    return WorkerConfig(**values)


async def wait_until(predicate: Callable[[], bool], limit: float = 20.0) -> None:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + limit
    while loop.time() < deadline:
        if predicate():
            return
        await asyncio.sleep(0.05)
    raise AssertionError("condición no cumplida a tiempo")


def process_runner(
    provider: str,
    *,
    metrics: Metrics | None = None,
    **config_overrides: Any,
) -> ProcessInferenceRunner:
    return ProcessInferenceRunner(
        runner_config(provider, **config_overrides),
        settings=make_settings(
            concurrency_slots=1,
            inference_timeout_seconds=5.0,
            startup_timeout_seconds=20.0,
            worker_retry_seconds=0.1,
        ),
        metrics=metrics,
        factory_spec=FACTORY_SPEC,
    )


def test_inline_runner_start_and_properties() -> None:
    provider = OkProvider()
    runner = InlineRunner(provider, settings=make_settings(concurrency_slots=2))

    assert runner.capacity == 2
    assert runner.in_flight == 0
    assert runner.ready is False
    assert runner.model_version is None
    assert runner.worker_rss_bytes == 0
    assert runner.model_name == "isnet-general-use"


async def test_inline_runner_success_and_stop() -> None:
    provider = OkProvider()
    runner = InlineRunner(provider, settings=make_settings(concurrency_slots=1))
    await runner.start()

    try:
        ready_before = runner.ready
        assert ready_before is True
        assert runner.model_version == provider.model_version
        assert runner.last_error is None
        result = await runner.infer(request_bytes())
        assert isinstance(result, InferenceResult)
        assert result.mask_png.startswith(b"\x89PNG")
        assert result.model == "isnet-general-use"
        with Image.open(io.BytesIO(result.mask_png)) as mask:
            assert mask.size == (96, 80)
        assert runner.in_flight == 0
    finally:
        await runner.stop()

    assert bool(runner.ready) is False
    with pytest.raises(ProviderUnavailableError):
        await runner.infer(request_bytes())


@pytest.mark.parametrize("provider_cls", [UnavailableProvider, WarmupFailProvider])
async def test_inline_runner_start_failure_leaves_unready(
    provider_cls: type[OkProvider],
) -> None:
    runner = InlineRunner(provider_cls(), settings=make_settings())
    await runner.start()

    assert runner.ready is False
    assert runner.last_error == "ProviderUnavailableError"
    with pytest.raises(ProviderUnavailableError):
        await runner.infer(request_bytes())


async def test_inline_runner_maps_timeout_and_records_metric() -> None:
    metrics = Metrics()
    runner = InlineRunner(
        SlowProvider(delay=0.2),
        settings=make_settings(inference_timeout_seconds=0.05),
        metrics=metrics,
    )
    await runner.start()

    with pytest.raises(InferenceTimeoutError):
        await runner.infer(request_bytes())

    text = metrics.render(runner=runner)
    assert 'cutly_ai_worker_restarts_total{reason="timeout"} 1' in text
    assert runner.in_flight == 0


@pytest.mark.parametrize("provider_cls", [OomProvider, MemoryErrorProvider])
async def test_inline_runner_maps_oom(provider_cls: type[OkProvider]) -> None:
    runner = InlineRunner(provider_cls(), settings=make_settings())
    await runner.start()

    with pytest.raises(OutOfMemoryInferenceError):
        await runner.infer(request_bytes())


async def test_inline_runner_propagates_provider_error() -> None:
    runner = InlineRunner(BrokenProvider(), settings=make_settings())
    await runner.start()

    with pytest.raises(ProviderError):
        await runner.infer(request_bytes())


async def test_inline_runner_rejects_concurrent_request_when_full() -> None:
    provider = BlockingProvider()
    runner = InlineRunner(provider, settings=make_settings(concurrency_slots=1))
    await runner.start()
    try:
        first = asyncio.create_task(runner.infer(request_bytes()))
        started = await asyncio.to_thread(provider.started.wait, 2.0)
        assert started
        assert runner.in_flight == 1

        with pytest.raises(ConcurrencyLimitError):
            await runner.infer(request_bytes())

        provider.release.set()
        result = await first
        assert result.mask_png.startswith(b"\x89PNG")
    finally:
        provider.release.set()
        await runner.stop()


async def test_inline_runner_queue_waits_and_rejects_when_queue_full() -> None:
    provider = BlockingProvider()
    metrics = Metrics()
    runner = InlineRunner(
        provider,
        settings=make_settings(
            concurrency_slots=1,
            queue_max_wait_seconds=2.0,
            queue_max_size=1,
        ),
        metrics=metrics,
    )
    await runner.start()
    try:
        first = asyncio.create_task(runner.infer(request_bytes()))
        started = await asyncio.to_thread(provider.started.wait, 2.0)
        assert started
        second = asyncio.create_task(runner.infer(request_bytes()))
        await wait_until(lambda: runner.queue_waiting == 1)

        assert "cutly_ai_queue_waiting 1" in metrics.render(runner=runner)
        with pytest.raises(ConcurrencyLimitError):
            await runner.infer(request_bytes())

        provider.release.set()
        results = await asyncio.gather(first, second)
        assert all(result.mask_png.startswith(b"\x89PNG") for result in results)
        assert runner.queue_waiting == 0
        assert runner.in_flight == 0

        text = metrics.render(runner=runner)
        assert "cutly_ai_queue_wait_seconds_count 1" in text
        assert 'cutly_ai_queue_rejections_total{reason="full"} 1' in text
        assert "cutly_ai_queue_waiting 0" in text
    finally:
        provider.release.set()
        await runner.stop()


async def test_inline_runner_queue_rejects_after_max_wait() -> None:
    provider = BlockingProvider()
    metrics = Metrics()
    runner = InlineRunner(
        provider,
        settings=make_settings(
            concurrency_slots=1,
            queue_max_wait_seconds=0.05,
            queue_max_size=1,
        ),
        metrics=metrics,
    )
    await runner.start()
    try:
        first = asyncio.create_task(runner.infer(request_bytes()))
        started = await asyncio.to_thread(provider.started.wait, 2.0)
        assert started

        with pytest.raises(ConcurrencyLimitError):
            await runner.infer(request_bytes())

        assert runner.queue_waiting == 0
        provider.release.set()
        result = await first
        assert result.mask_png.startswith(b"\x89PNG")
        text = metrics.render(runner=runner)
        assert 'cutly_ai_queue_rejections_total{reason="timeout"} 1' in text
        assert "cutly_ai_queue_wait_seconds_count 0" in text
    finally:
        provider.release.set()
        await runner.stop()


async def test_inline_runner_cancelled_waiter_does_not_leak_slot() -> None:
    provider = BlockingProvider()
    runner = InlineRunner(
        provider,
        settings=make_settings(
            concurrency_slots=1,
            queue_max_wait_seconds=2.0,
            queue_max_size=1,
        ),
    )
    await runner.start()
    try:
        first = asyncio.create_task(runner.infer(request_bytes()))
        started = await asyncio.to_thread(provider.started.wait, 2.0)
        assert started
        waiter = asyncio.create_task(runner.infer(request_bytes()))
        await wait_until(lambda: runner.queue_waiting == 1)
        waiter.cancel()
        with pytest.raises(asyncio.CancelledError):
            await waiter
        assert runner.queue_waiting == 0

        provider.release.set()
        result = await first
        assert result.mask_png.startswith(b"\x89PNG")
        assert runner.in_flight == 0

        later = await runner.infer(request_bytes())
        assert later.mask_png.startswith(b"\x89PNG")
    finally:
        provider.release.set()
        await runner.stop()


async def test_process_runner_queue_waits_for_busy_worker() -> None:
    metrics = Metrics()
    runner = ProcessInferenceRunner(
        runner_config("test-slow"),
        settings=make_settings(
            concurrency_slots=1,
            queue_max_wait_seconds=5.0,
            queue_max_size=1,
            inference_timeout_seconds=5.0,
            startup_timeout_seconds=20.0,
            worker_retry_seconds=0.1,
        ),
        metrics=metrics,
        factory_spec=FACTORY_SPEC,
    )
    await runner.start()
    try:
        first = asyncio.create_task(runner.infer(request_bytes()))
        await wait_until(lambda: runner.in_flight == 1)
        second = asyncio.create_task(runner.infer(request_bytes()))
        await wait_until(lambda: runner.queue_waiting == 1)
        with pytest.raises(ConcurrencyLimitError):
            await runner.infer(request_bytes())

        results = await asyncio.gather(first, second)
        assert all(result.mask_png.startswith(b"\x89PNG") for result in results)
        assert runner.queue_waiting == 0
        text = metrics.render(runner=runner)
        assert "cutly_ai_queue_wait_seconds_count 1" in text
        assert 'cutly_ai_queue_rejections_total{reason="full"} 1' in text
    finally:
        await runner.stop()


async def test_process_runner_start_infer_and_stop() -> None:
    metrics = Metrics()
    runner = process_runner("test-ok", metrics=metrics)

    with pytest.raises(ProviderUnavailableError):
        await runner.infer(request_bytes())

    await runner.start()
    try:
        await runner.start()
        ready_before = runner.ready
        rss_before = runner.worker_rss_bytes
        assert ready_before is True
        assert runner.capacity == 1
        assert runner.in_flight == 0
        assert runner.model_name == "isnet-general-use"
        assert runner.model_version == stable_version("test:test-ok:isnet-general-use")
        assert rss_before > 0
        assert runner.last_error is None

        result = await runner.infer(request_bytes((100, 64)))
        assert result.mask_png.startswith(b"\x89PNG")
        assert result.model == "isnet-general-use"
        assert result.model_version == stable_version("test:test-ok:isnet-general-use")
        assert result.refined is False
        with Image.open(io.BytesIO(result.mask_png)) as mask:
            assert mask.format == "PNG"
            assert mask.mode == "L"
            assert mask.size == (100, 64)

        text = metrics.render(runner=runner)
        assert "cutly_ai_model_ready 1" in text
        assert "cutly_ai_capacity 1" in text
        assert "cutly_ai_worker_rss_bytes " in text
    finally:
        await runner.stop()

    assert bool(runner.ready) is False
    assert int(runner.worker_rss_bytes) == 0
    await runner.stop()


async def test_process_runner_recycles_worker_after_max_jobs() -> None:
    metrics = Metrics()
    runner = process_runner("test-ok", metrics=metrics, worker_max_jobs=1)
    await runner.start()
    try:
        first = await runner.infer(request_bytes())
        assert first.mask_png.startswith(b"\x89PNG")
        await wait_until(lambda: runner.ready)
        second = await runner.infer(request_bytes())
        assert second.mask_png.startswith(b"\x89PNG")
        await wait_until(lambda: runner.ready)
        text = metrics.render(runner=runner)
        assert 'cutly_ai_worker_restarts_total{reason="recycle"} 2' in text
    finally:
        await runner.stop()


async def test_process_runner_timeout_recycles_worker() -> None:
    metrics = Metrics()
    runner = ProcessInferenceRunner(
        runner_config("test-slow"),
        settings=make_settings(
            concurrency_slots=1,
            inference_timeout_seconds=0.15,
            startup_timeout_seconds=20.0,
            worker_retry_seconds=0.1,
        ),
        metrics=metrics,
        factory_spec=FACTORY_SPEC,
    )
    await runner.start()
    try:
        with pytest.raises(InferenceTimeoutError):
            await runner.infer(request_bytes())
        await wait_until(lambda: runner.ready)
    finally:
        await runner.stop()
    assert 'cutly_ai_worker_restarts_total{reason="timeout"} 1' in metrics.render(runner=runner)


@pytest.mark.parametrize("provider", ["test-oom", "test-memory-error"])
async def test_process_runner_maps_oom_and_recovers(provider: str) -> None:
    metrics = Metrics()
    runner = process_runner(provider, metrics=metrics)
    await runner.start()
    try:
        with pytest.raises(OutOfMemoryInferenceError):
            await runner.infer(request_bytes())
        await wait_until(lambda: runner.ready)
    finally:
        await runner.stop()
    assert 'cutly_ai_worker_restarts_total{reason="oom"} 1' in metrics.render(runner=runner)


async def test_process_runner_maps_provider_error() -> None:
    runner = process_runner("test-broken")
    await runner.start()
    try:
        with pytest.raises(ProviderError):
            await runner.infer(request_bytes())
        assert runner.ready is True
    finally:
        await runner.stop()


async def test_process_runner_maps_worker_crash_and_recovers() -> None:
    metrics = Metrics()
    runner = process_runner("test-crash", metrics=metrics)
    await runner.start()
    try:
        with pytest.raises(WorkerCrashedError):
            await runner.infer(request_bytes())
        await wait_until(lambda: runner.ready)
    finally:
        await runner.stop()
    assert 'cutly_ai_worker_restarts_total{reason="crash"} 1' in metrics.render(runner=runner)


@pytest.mark.parametrize("provider", ["test-unavailable", "test-warmup-fail"])
async def test_process_runner_reports_unavailable_worker(provider: str) -> None:
    runner = process_runner(provider)
    await runner.start()
    try:
        assert runner.ready is False
        assert runner.model_version is None
        with pytest.raises(ProviderUnavailableError):
            await runner.infer(request_bytes())
    finally:
        await runner.stop()


async def test_process_runner_cancellation_restarts_worker() -> None:
    metrics = Metrics()
    runner = process_runner("test-slow", metrics=metrics)
    await runner.start()
    try:
        task = asyncio.create_task(runner.infer(request_bytes()))
        await wait_until(lambda: runner.in_flight == 1)
        await asyncio.sleep(0.1)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        await wait_until(lambda: runner.ready)
        result = await runner.infer(request_bytes())
        assert result.mask_png.startswith(b"\x89PNG")
    finally:
        await runner.stop()
    text = metrics.render(runner=runner)
    assert 'cutly_ai_worker_restarts_total{reason="cancel"} 1' in text


async def test_process_runner_rejects_concurrent_request_when_full() -> None:
    runner = process_runner("test-slow")
    await runner.start()
    try:
        first = asyncio.create_task(runner.infer(request_bytes()))
        await wait_until(lambda: runner.in_flight == 1)
        await asyncio.sleep(0.1)
        with pytest.raises(ConcurrencyLimitError):
            await runner.infer(request_bytes())
        result = await first
        assert result.mask_png.startswith(b"\x89PNG")
    finally:
        await runner.stop()
