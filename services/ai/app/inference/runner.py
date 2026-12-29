"""Ejecución de inferencia con semáforo, timeout duro y workers reciclables."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import multiprocessing
import queue
import secrets
import time
from collections import deque
from collections.abc import Callable
from typing import Any, Protocol

from app.errors import (
    ConcurrencyLimitError,
    InferenceTimeoutError,
    OutOfMemoryInferenceError,
    ProviderError,
    ProviderOutOfMemoryError,
    ProviderUnavailableError,
    WorkerCrashedError,
)
from app.inference.types import InferenceRequest, InferenceResult, WorkerConfig
from app.inference.worker import worker_main
from app.logging_config import log_event
from app.metrics import Metrics
from app.providers.base import BackgroundRemovalProvider

logger = logging.getLogger("cutly_ai.runner")

_EMPTY = object()
_CLOSED = object()


class _AdmissionQueue:
    """Semáforo con cola FIFO acotada y espera máxima (en el event loop).

    Sin cola (`max_wait_seconds <= 0` o `max_size == 0`) una petición sin slot
    se rechaza al instante. Con cola, las primeras `max_size` peticiones
    esperan hasta `max_wait_seconds`; el resto se rechaza sin esperar.
    """

    def __init__(
        self,
        capacity: int,
        *,
        max_wait_seconds: float,
        max_size: int,
        metrics: Metrics | None = None,
    ) -> None:
        self._available = max(1, capacity)
        self._max_wait_seconds = max(0.0, float(max_wait_seconds))
        self._max_size = max(0, int(max_size))
        self._waiters: deque[asyncio.Future[None]] = deque()
        self._metrics = metrics

    @property
    def waiting(self) -> int:
        return len(self._waiters)

    @property
    def enabled(self) -> bool:
        return self._max_wait_seconds > 0.0 and self._max_size > 0

    def _reject(self, reason: str) -> ConcurrencyLimitError:
        if self._metrics:
            self._metrics.record_queue_rejection(reason)
        if reason == "timeout":
            return ConcurrencyLimitError("la cola de inferencia agotó el tiempo máximo")
        return ConcurrencyLimitError("sin slots de inferencia libres")

    def _drop_waiter(self, waiter: asyncio.Future[None]) -> None:
        with contextlib.suppress(ValueError):
            self._waiters.remove(waiter)

    async def acquire(self) -> None:
        if self._available > 0:
            self._available -= 1
            return
        if not self.enabled or len(self._waiters) >= self._max_size:
            raise self._reject("full")
        loop = asyncio.get_running_loop()
        waiter: asyncio.Future[None] = loop.create_future()
        self._waiters.append(waiter)
        started = time.perf_counter()
        try:
            await asyncio.wait_for(waiter, timeout=self._max_wait_seconds)
        except TimeoutError as exc:
            self._drop_waiter(waiter)
            if waiter.done() and not waiter.cancelled() and waiter.exception() is None:
                self.release()
            raise self._reject("timeout") from exc
        except asyncio.CancelledError:
            self._drop_waiter(waiter)
            if waiter.done() and not waiter.cancelled() and waiter.exception() is None:
                self.release()
            raise
        if self._metrics:
            self._metrics.record_queue_wait(time.perf_counter() - started)

    def release(self) -> None:
        while self._waiters:
            waiter = self._waiters.popleft()
            if not waiter.done():
                waiter.set_result(None)
                return
        self._available += 1


class InferenceRunner(Protocol):
    @property
    def capacity(self) -> int: ...

    @property
    def in_flight(self) -> int: ...

    @property
    def queue_waiting(self) -> int: ...

    @property
    def ready(self) -> bool: ...

    @property
    def model_name(self) -> str: ...

    @property
    def model_version(self) -> str | None: ...

    @property
    def worker_rss_bytes(self) -> int: ...

    async def start(self) -> None: ...

    async def stop(self) -> None: ...

    async def infer(self, request: InferenceRequest) -> InferenceResult: ...


class InlineRunner:
    """Runner en proceso para tests de API y desarrollo con proveedor inyectado.

    El servicio real usa `ProcessInferenceRunner`; este runner permite probar
    límites, autenticación y mapeo de errores sin cargar pesos ni lanzar
    subprocesos.
    """

    def __init__(
        self,
        provider: BackgroundRemovalProvider,
        *,
        settings: Any,
        metrics: Metrics | None = None,
    ) -> None:
        self._provider = provider
        self._timeout = float(settings.inference_timeout_seconds)
        self._capacity = int(settings.concurrency_slots)
        self._metrics = metrics
        self._admission = _AdmissionQueue(
            self._capacity,
            max_wait_seconds=float(settings.queue_max_wait_seconds),
            max_size=int(settings.queue_max_size),
            metrics=metrics,
        )
        self._in_flight = 0
        self._ready = False
        self._model_version: str | None = None
        self._last_error: str | None = None
        self._model_name = provider.model_name

    @property
    def capacity(self) -> int:
        return self._capacity

    @property
    def in_flight(self) -> int:
        return self._in_flight

    @property
    def queue_waiting(self) -> int:
        return self._admission.waiting

    @property
    def ready(self) -> bool:
        return self._ready

    @property
    def model_name(self) -> str:
        return self._model_name

    @property
    def model_version(self) -> str | None:
        return self._model_version

    @property
    def worker_rss_bytes(self) -> int:
        return 0

    @property
    def last_error(self) -> str | None:
        return self._last_error

    async def start(self) -> None:
        try:
            await asyncio.to_thread(self._provider.load)
            await asyncio.to_thread(self._provider.warmup)
        except Exception as exc:
            self._ready = False
            self._last_error = type(exc).__name__
            log_event(
                logger,
                "model_unavailable",
                level=logging.ERROR,
                errorType=type(exc).__name__,
            )
            return
        self._ready = True
        self._model_version = self._provider.model_version
        self._model_name = self._provider.model_name

    async def stop(self) -> None:
        self._ready = False

    async def infer(self, request: InferenceRequest) -> InferenceResult:
        if not self._ready:
            raise ProviderUnavailableError("modelo no disponible")
        await self._admission.acquire()
        self._in_flight += 1
        try:
            try:
                result = await asyncio.wait_for(
                    asyncio.to_thread(
                        self._provider.remove_background,
                        request.image_png,
                        refine=request.refine,
                    ),
                    timeout=self._timeout,
                )
            except TimeoutError as exc:
                if self._metrics:
                    self._metrics.record_restart("timeout")
                raise InferenceTimeoutError("timeout de inferencia") from exc
            except MemoryError as exc:
                raise OutOfMemoryInferenceError("memoria agotada") from exc
            except ProviderOutOfMemoryError as exc:
                raise OutOfMemoryInferenceError("memoria agotada") from exc
            return InferenceResult(
                mask_png=result.mask_png,
                model=result.model,
                model_version=result.model_version,
                refined=result.refined,
            )
        finally:
            self._in_flight -= 1
            self._admission.release()


class _WorkerSlot:
    """Un proceso worker y su ciclo de vida (reinicio tras fallo/timeout/recycle)."""

    def __init__(
        self,
        index: int,
        *,
        config: WorkerConfig,
        factory_spec: str,
        timeout_seconds: float,
        startup_timeout_seconds: float,
        retry_seconds: float,
        metrics: Metrics,
        ctx: Any,
        on_ready: Callable[[_WorkerSlot, str, str], None],
        on_initial_done: Callable[[], None],
    ) -> None:
        self.index = index
        self._config = config
        self._factory_spec = factory_spec
        self._timeout = timeout_seconds
        self._startup_timeout = startup_timeout_seconds
        self._retry = retry_seconds
        self._metrics = metrics
        self._ctx = ctx
        self._on_ready = on_ready
        self._on_initial_done = on_initial_done

        self.ready = False
        self.busy = False
        self.rss_bytes = 0
        self._process: multiprocessing.Process | None = None
        self._input_queue: Any = None
        self._output_queue: Any = None
        self._reader_task: asyncio.Task[None] | None = None
        self._supervisor_task: asyncio.Task[None] | None = None
        self._generation_stop: asyncio.Event | None = None
        self._ready_future: asyncio.Future[None] | None = None
        self._pending_future: asyncio.Future[InferenceResult] | None = None
        self._pending_id: str | None = None
        self._restart_event: asyncio.Event | None = None
        self._restart_reason: str | None = None
        self._stop_event: asyncio.Event | None = None
        self._expected_exit = False
        self._reported_initial = False

    def bind(self) -> None:
        self._restart_event = asyncio.Event()
        self._stop_event = asyncio.Event()

    def start(self) -> None:
        self._supervisor_task = asyncio.create_task(self._supervise())

    async def request_stop(self) -> None:
        if self._stop_event is not None:
            self._stop_event.set()
        if self._restart_event is not None:
            self._restart_event.set()
        for future in (self._ready_future, self._pending_future):
            if future is not None and not future.done():
                future.set_exception(ProviderUnavailableError("servicio deteniéndose"))

    def request_restart(self, reason: str) -> None:
        self.ready = False
        if self._restart_reason is None:
            self._restart_reason = reason
        if self._restart_event is not None:
            self._restart_event.set()

    async def _supervise(self) -> None:
        stop_event = self._stop_event
        if stop_event is None:
            return
        while not stop_event.is_set():
            started = False
            became_ready = False
            first_attempt = not self._reported_initial
            try:
                self._start_generation()
                started = True
                await self._wait_for_ready()
                self.ready = True
                became_ready = True
                if first_attempt:
                    self._reported_initial = True
                    self._on_initial_done()
                await self._wait_for_restart_or_stop()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.ready = False
                log_event(
                    logger,
                    "worker_unavailable",
                    level=logging.ERROR,
                    slot=self.index,
                    errorType=type(exc).__name__,
                    error=str(exc)[:200],
                )
                if not self._reported_initial:
                    self._reported_initial = True
                    self._on_initial_done()
                if not stop_event.is_set():
                    with contextlib.suppress(TimeoutError):
                        await asyncio.wait_for(stop_event.wait(), timeout=self._retry)
            finally:
                reason = self._restart_reason
                self.ready = False
                if started:
                    await self._cleanup_generation()
                if became_ready and reason:
                    self._metrics.record_restart(reason)
                    log_event(
                        logger,
                        "worker_recycled",
                        level=logging.INFO,
                        slot=self.index,
                        reason=reason,
                    )

    def _start_generation(self) -> None:
        loop = asyncio.get_running_loop()
        self._restart_reason = None
        if self._restart_event is not None:
            self._restart_event.clear()
        self._expected_exit = False
        self._generation_stop = asyncio.Event()
        self._ready_future = loop.create_future()
        self._input_queue = self._ctx.Queue()
        self._output_queue = self._ctx.Queue()
        self._process = self._ctx.Process(
            target=worker_main,
            args=(
                self._factory_spec,
                self._config,
                self._input_queue,
                self._output_queue,
            ),
            daemon=True,
        )
        self._process.start()
        self._reader_task = asyncio.create_task(self._read_loop())

    async def _wait_for_ready(self) -> None:
        ready_future = self._ready_future
        if ready_future is None:
            raise ProviderUnavailableError("worker no disponible")
        try:
            await asyncio.wait_for(
                asyncio.shield(ready_future),
                timeout=self._startup_timeout,
            )
        except TimeoutError as exc:
            raise ProviderUnavailableError("timeout esperando al worker") from exc

    async def _wait_for_restart_or_stop(self) -> None:
        restart_event = self._restart_event
        stop_event = self._stop_event
        if restart_event is None or stop_event is None:
            return
        restart_task = asyncio.create_task(restart_event.wait())
        stop_task = asyncio.create_task(stop_event.wait())
        try:
            await asyncio.wait({restart_task, stop_task}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in (restart_task, stop_task):
                if not task.done():
                    task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task

    def _handle_message(self, message: dict[str, Any]) -> bool:
        kind = message.get("type")
        if kind == "ready":
            self.rss_bytes = int(message.get("rss_bytes") or 0)
            model = str(message.get("model") or self._config.model_name)
            version = str(message.get("model_version") or self._config.model_sha256)
            self._on_ready(self, model, version)
            if self._ready_future is not None and not self._ready_future.done():
                self._ready_future.set_result(None)
            return True
        if kind == "fatal":
            error = str(message.get("error") or "ProviderUnavailableError")
            if self._ready_future is not None and not self._ready_future.done():
                self._ready_future.set_exception(
                    ProviderUnavailableError(f"worker no pudo cargar el modelo ({error})")
                )
            return False
        if kind == "result":
            self.rss_bytes = int(message.get("rss_bytes") or 0)
            result_id = message.get("id")
            future = self._pending_future
            if future is not None and not future.done() and result_id == self._pending_id:
                if message.get("ok"):
                    future.set_result(
                        InferenceResult(
                            mask_png=bytes(message["mask_png"]),
                            model=str(message.get("model") or self._config.model_name),
                            model_version=str(
                                message.get("model_version") or self._config.model_sha256
                            ),
                            refined=bool(message.get("provider_refined")),
                        )
                    )
                elif message.get("error") == "oom":
                    future.set_exception(OutOfMemoryInferenceError("memoria agotada en worker"))
                else:
                    error_type = str(message.get("error_type") or "ProviderError")
                    future.set_exception(ProviderError(f"fallo del proveedor ({error_type})"))
            if message.get("error") == "oom":
                self._expected_exit = True
                self.request_restart("oom")
                return False
            if message.get("recycle"):
                self._expected_exit = True
                self.request_restart("recycle")
                return False
            return True
        return True

    async def _read_loop(self) -> None:
        generation_stop = self._generation_stop
        output_queue = self._output_queue
        process = self._process
        if generation_stop is None or output_queue is None or process is None:
            return
        try:
            while not generation_stop.is_set():
                message = await asyncio.to_thread(_queue_get, output_queue, 0.2)
                if generation_stop.is_set():
                    return
                if message is _EMPTY:
                    if not process.is_alive() and not self._expected_exit:
                        await asyncio.sleep(0.05)
                        for item in _drain_queue(output_queue):
                            if not self._handle_message(item):
                                return
                        if not process.is_alive() and not self._expected_exit:
                            self._report_crash()
                            return
                    continue
                if message is _CLOSED:
                    if not self._expected_exit:
                        self._report_crash()
                    return
                if not self._handle_message(message):
                    return
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            if not self._expected_exit and not generation_stop.is_set():
                self._report_crash(exc)

    def _report_crash(self, cause: Exception | None = None) -> None:
        error = WorkerCrashedError("el worker terminó inesperadamente")
        if self._ready_future is not None and not self._ready_future.done():
            self._ready_future.set_exception(error)
        future = self._pending_future
        if future is not None and not future.done():
            future.set_exception(error)
        self.request_restart("crash")
        log_event(
            logger,
            "worker_crashed",
            level=logging.ERROR,
            slot=self.index,
            errorType=type(cause).__name__ if cause else "WorkerCrashedError",
        )

    async def _cleanup_generation(self) -> None:
        if self._generation_stop is not None:
            self._generation_stop.set()
        if self._reader_task is not None:
            self._reader_task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._reader_task
            self._reader_task = None
        process = self._process
        if process is not None:
            if process.is_alive():
                process.terminate()
                await asyncio.to_thread(process.join, 1.0)
            if process.is_alive():
                process.kill()
                await asyncio.to_thread(process.join, 1.0)
            with contextlib.suppress(Exception):
                process.close()
        self._process = None
        for queue_obj in (self._input_queue, self._output_queue):
            if queue_obj is not None:
                with contextlib.suppress(Exception):
                    queue_obj.cancel_join_thread()
                    queue_obj.close()
        self._input_queue = None
        self._output_queue = None
        self._ready_future = None
        self._pending_future = None
        self._pending_id = None

    async def infer(self, request: InferenceRequest) -> InferenceResult:
        if not self.ready or self._input_queue is None:
            raise ProviderUnavailableError("worker no disponible")
        if self.busy:
            raise ConcurrencyLimitError("worker ocupado")
        self.busy = True
        loop = asyncio.get_running_loop()
        future: asyncio.Future[InferenceResult] = loop.create_future()
        self._pending_future = future
        self._pending_id = secrets.token_hex(8)
        task = {
            "id": self._pending_id,
            "image_png": request.image_png,
            "refine": request.refine,
        }
        try:
            await asyncio.to_thread(self._input_queue.put, task)
            return await asyncio.wait_for(future, timeout=self._timeout)
        except TimeoutError as exc:
            self.request_restart("timeout")
            raise InferenceTimeoutError("timeout duro de inferencia") from exc
        except asyncio.CancelledError:
            self.request_restart("cancel")
            raise
        except OutOfMemoryInferenceError:
            self.request_restart("oom")
            raise
        except WorkerCrashedError:
            self.request_restart("crash")
            raise
        finally:
            self.busy = False
            if self._pending_future is future:
                self._pending_future = None
                self._pending_id = None


class ProcessInferenceRunner:
    """Pool de slots con workers en procesos separados y reciclado automático."""

    def __init__(
        self,
        config: WorkerConfig,
        *,
        settings: Any,
        metrics: Metrics | None = None,
        factory_spec: str = "app.providers.factory:create_provider",
        start_method: str = "spawn",
    ) -> None:
        self._config = config
        self._slots_count = int(settings.concurrency_slots)
        self._timeout = float(settings.inference_timeout_seconds)
        self._startup_timeout = float(settings.startup_timeout_seconds)
        self._retry = float(settings.worker_retry_seconds)
        self._queue_max_wait = float(settings.queue_max_wait_seconds)
        self._queue_max_size = int(settings.queue_max_size)
        self._metrics = metrics or Metrics()
        self._factory_spec = factory_spec
        self._ctx: Any = multiprocessing.get_context(start_method)
        self._slots: list[_WorkerSlot] = []
        self._admission: _AdmissionQueue | None = None
        self._in_flight = 0
        self._model_name = config.model_name
        self._model_version: str | None = None
        self._initial_attempts = 0
        self._state_event: asyncio.Event | None = None
        self._started = False
        self._last_error: str | None = None

    @property
    def capacity(self) -> int:
        return self._slots_count

    @property
    def in_flight(self) -> int:
        return self._in_flight

    @property
    def queue_waiting(self) -> int:
        return self._admission.waiting if self._admission else 0

    @property
    def ready(self) -> bool:
        return any(slot.ready for slot in self._slots)

    @property
    def model_name(self) -> str:
        return self._model_name

    @property
    def model_version(self) -> str | None:
        return self._model_version

    @property
    def worker_rss_bytes(self) -> int:
        return sum(slot.rss_bytes for slot in self._slots)

    @property
    def last_error(self) -> str | None:
        return self._last_error

    async def start(self) -> None:
        if self._started:
            return
        self._started = True
        self._admission = _AdmissionQueue(
            self._slots_count,
            max_wait_seconds=self._queue_max_wait,
            max_size=self._queue_max_size,
            metrics=self._metrics,
        )
        self._state_event = asyncio.Event()
        for index in range(self._slots_count):
            slot = _WorkerSlot(
                index,
                config=self._config,
                factory_spec=self._factory_spec,
                timeout_seconds=self._timeout,
                startup_timeout_seconds=self._startup_timeout,
                retry_seconds=self._retry,
                metrics=self._metrics,
                ctx=self._ctx,
                on_ready=self._on_slot_ready,
                on_initial_done=self._on_initial_done,
            )
            slot.bind()
            self._slots.append(slot)
        for slot in self._slots:
            slot.start()
        try:
            await asyncio.wait_for(
                self._wait_initial_attempts(),
                timeout=self._startup_timeout,
            )
        except TimeoutError:
            log_event(
                logger,
                "worker_startup_timeout",
                level=logging.ERROR,
                timeoutSeconds=self._startup_timeout,
            )

    async def _wait_initial_attempts(self) -> None:
        state_event = self._state_event
        if state_event is None:
            return
        while self._initial_attempts < self._slots_count:
            state_event.clear()
            if self._initial_attempts >= self._slots_count:
                return
            await state_event.wait()

    def _on_initial_done(self) -> None:
        self._initial_attempts += 1
        if self._state_event is not None:
            self._state_event.set()

    def _on_slot_ready(self, slot: _WorkerSlot, model: str, version: str) -> None:
        del slot
        self._model_name = model
        self._model_version = version
        self._last_error = None

    async def stop(self) -> None:
        if not self._started:
            return
        tasks: list[asyncio.Task[None]] = []
        for slot in self._slots:
            await slot.request_stop()
            if slot._supervisor_task is not None:
                tasks.append(slot._supervisor_task)
        if tasks:
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(
                    asyncio.gather(*tasks, return_exceptions=True),
                    timeout=5.0,
                )
            for task in tasks:
                if not task.done():
                    task.cancel()
        self._slots.clear()
        self._started = False

    async def infer(self, request: InferenceRequest) -> InferenceResult:
        if not self.ready:
            raise ProviderUnavailableError("modelo no disponible")
        admission = self._admission
        if admission is None:
            raise ProviderUnavailableError("runner no iniciado")
        await admission.acquire()
        self._in_flight += 1
        slot: _WorkerSlot | None = None
        try:
            slot = next(
                (candidate for candidate in self._slots if candidate.ready and not candidate.busy),
                None,
            )
            if slot is None:
                raise ProviderUnavailableError("ningún worker listo")
            return await slot.infer(request)
        finally:
            if slot is not None:
                slot.busy = False
            self._in_flight -= 1
            admission.release()


def _queue_get(q: Any, timeout: float) -> Any:
    try:
        return q.get(timeout=timeout)
    except queue.Empty:
        return _EMPTY
    except (EOFError, OSError, ValueError):
        return _CLOSED


def _drain_queue(q: Any) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    while True:
        try:
            items.append(q.get_nowait())
        except Exception:
            return items
