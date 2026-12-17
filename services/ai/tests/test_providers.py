from __future__ import annotations

import hashlib
import io
import os
import sys
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any

import httpx
import pytest
from PIL import Image, ImageDraw

from app.config import KNOWN_MODEL_SHA256, Settings
from app.errors import (
    ProviderError,
    ProviderOutOfMemoryError,
    ProviderUnavailableError,
)
from app.image_processing import combine_mask, prepare_image
from app.inference.types import ProviderResult, WorkerConfig, stable_version
from app.providers.factory import create_provider
from app.providers.fake import FakeProvider, make_mask_png
from app.providers.local import LocalRembgProvider, _warmup_png, sha256_file
from app.providers.managed import FallbackProvider, ManagedHttpProvider
from tests.fakes import BaseTestProvider, BrokenProvider, OkProvider
from tests.helpers import make_png, make_settings

MODEL_BYTES = b"fake-model-weights-for-tests"


def worker_config(tmp_path: Path, **overrides: Any) -> WorkerConfig:
    model_dir = tmp_path / "models" / "isnet-general-use"
    model_dir.mkdir(parents=True, exist_ok=True)
    (model_dir / "isnet-general-use.onnx").write_bytes(MODEL_BYTES)
    values: dict[str, Any] = {
        "provider": "local",
        "model_name": "isnet-general-use",
        "model_sha256": hashlib.sha256(MODEL_BYTES).hexdigest(),
        "rembg_home": str(tmp_path),
        "onnx_threads": 2,
        "log_level": "INFO",
        "worker_max_jobs": 100,
    }
    values.update(overrides)
    return WorkerConfig(**values)


def fake_modules(
    *,
    remove: Any = None,
    new_session: Any = None,
) -> tuple[ModuleType, ModuleType]:
    ort = ModuleType("onnxruntime")

    class SessionOptions:
        def __init__(self) -> None:
            self.intra_op_num_threads = 0
            self.inter_op_num_threads = 0

    ort.SessionOptions = SessionOptions  # type: ignore[attr-defined]

    rembg = ModuleType("rembg")
    rembg.new_session = new_session or (  # type: ignore[attr-defined]
        lambda *args, **kwargs: SimpleNamespace(args=args, kwargs=kwargs)
    )
    rembg.remove = remove or (  # type: ignore[attr-defined]
        lambda data, **kwargs: make_mask_png((64, 64))
    )
    return ort, rembg


def install_fake_modules(
    monkeypatch: pytest.MonkeyPatch,
    *,
    remove: Any = None,
    new_session: Any = None,
) -> tuple[ModuleType, ModuleType]:
    ort, rembg = fake_modules(remove=remove, new_session=new_session)
    monkeypatch.setitem(sys.modules, "onnxruntime", ort)
    monkeypatch.setitem(sys.modules, "rembg", rembg)
    return ort, rembg


def test_worker_config_from_settings_and_model_path() -> None:
    settings = make_settings(
        managed_fallback_enabled=True,
        managed_fallback_url="https://provider.example/remove",
        managed_fallback_api_key="secret",
    )
    config = WorkerConfig.from_settings(settings)

    assert config.provider == "fake"
    assert config.model_name == "isnet-general-use"
    assert config.model_sha256 == KNOWN_MODEL_SHA256["isnet-general-use"]
    assert config.model_path == settings.rembg_home / "models" / "isnet-general-use" / (
        "isnet-general-use.onnx"
    )
    assert config.managed_fallback_enabled is True
    assert config.managed_fallback_url == "https://provider.example/remove"
    assert config.managed_fallback_api_key == "secret"
    assert config.managed_fallback_api_key_header == "X-Api-Key"


def test_stable_version_is_deterministic_hex() -> None:
    first = stable_version("namespace")
    assert first == stable_version("namespace")
    assert len(first) == 16
    assert all(c in "0123456789abcdef" for c in first)
    assert first != stable_version("other")


def test_fake_provider_matches_input_size_and_requires_load() -> None:
    provider = FakeProvider(worker_config(Path("unused"), provider="fake"))
    with pytest.raises(RuntimeError):
        provider.warmup()
    with pytest.raises(RuntimeError):
        provider.remove_background(make_png(80, 60), refine=False)

    provider.load()
    provider.warmup()
    result = provider.remove_background(make_png(80, 60), refine=True)

    assert result.model == "isnet-general-use"
    assert result.model_version == stable_version("fake:isnet-general-use")
    assert result.refined is True
    with Image.open(io.BytesIO(result.mask_png)) as mask:
        assert mask.format == "PNG"
        assert mask.mode == "L"
        assert mask.size == (80, 60)


def test_sha256_file_and_warmup_png_are_valid(tmp_path: Path) -> None:
    path = tmp_path / "weights.bin"
    path.write_bytes(b"abc")
    assert sha256_file(path) == hashlib.sha256(b"abc").hexdigest()

    with Image.open(io.BytesIO(_warmup_png())) as image:
        assert image.format == "PNG"
        assert image.size == (64, 64)


def test_local_provider_rejects_missing_model(tmp_path: Path) -> None:
    config = worker_config(tmp_path)
    config.model_path.unlink()
    provider = LocalRembgProvider(config)

    with pytest.raises(ProviderUnavailableError, match="no encontrado"):
        provider.load()
    with pytest.raises(ProviderUnavailableError, match="no cargado"):
        provider.warmup()
    with pytest.raises(ProviderUnavailableError, match="no cargado"):
        provider.remove_background(make_png(), refine=False)


def test_local_provider_rejects_checksum_mismatch(tmp_path: Path) -> None:
    config = worker_config(tmp_path, model_sha256="0" * 64)
    provider = LocalRembgProvider(config)

    with pytest.raises(ProviderUnavailableError, match="SHA-256"):
        provider.load()


def test_local_provider_load_warmup_and_remove(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, Any] = {}

    def new_session(name: str, **kwargs: Any) -> object:
        captured["name"] = name
        captured["kwargs"] = kwargs
        return object()

    calls: list[dict[str, Any]] = []

    def remove(data: bytes, **kwargs: Any) -> bytes:
        calls.append({"data": data, "kwargs": kwargs})
        with Image.open(io.BytesIO(data)) as image:
            return make_mask_png(image.size)

    ort, _ = install_fake_modules(monkeypatch, remove=remove, new_session=new_session)
    monkeypatch.setenv("REMBG_HOME", "initial")
    monkeypatch.setenv("U2NET_HOME", "legacy")
    monkeypatch.delenv("OMP_NUM_THREADS", raising=False)

    config = worker_config(tmp_path, onnx_threads=3)
    provider = LocalRembgProvider(config)
    assert provider.model_version == config.model_sha256

    provider.load()

    assert provider.model_version == hashlib.sha256(MODEL_BYTES).hexdigest()
    assert os.environ["REMBG_HOME"] == str(tmp_path)
    assert "U2NET_HOME" not in os.environ
    assert os.environ["OMP_NUM_THREADS"] == "3"
    assert captured["name"] == "isnet-general-use"
    options = captured["kwargs"]["sess_opts"]
    assert isinstance(options, ort.SessionOptions)
    assert options.intra_op_num_threads == 3
    assert options.inter_op_num_threads == 1
    assert captured["kwargs"]["providers"] == ["CPUExecutionProvider"]

    provider.warmup()
    assert len(calls) == 1
    assert calls[0]["kwargs"]["only_mask"] is True
    assert calls[0]["kwargs"]["post_process_mask"] is False

    result = provider.remove_background(make_png(72, 64), refine=True)
    assert isinstance(result, ProviderResult)
    assert result.model == "isnet-general-use"
    assert result.model_version == config.model_sha256
    assert result.refined is False
    assert len(calls) == 2


def test_local_provider_maps_session_load_failure(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def failing_session(*args: Any, **kwargs: Any) -> object:
        raise RuntimeError("onnx failed")

    install_fake_modules(monkeypatch, new_session=failing_session)
    provider = LocalRembgProvider(worker_config(tmp_path))

    with pytest.raises(ProviderUnavailableError, match="RuntimeError"):
        provider.load()


@pytest.mark.parametrize(
    ("behaviour", "expected"),
    [
        ("memory_error", ProviderOutOfMemoryError),
        ("oom_text", ProviderOutOfMemoryError),
        ("generic", ProviderError),
        ("non_bytes", ProviderError),
    ],
)
def test_local_provider_maps_inference_errors(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    behaviour: str,
    expected: type[Exception],
) -> None:
    def remove(data: bytes, **kwargs: Any) -> Any:
        del data, kwargs
        if behaviour == "memory_error":
            raise MemoryError("boom")
        if behaviour == "oom_text":
            raise RuntimeError("CUDA Out Of Memory")
        if behaviour == "generic":
            raise RuntimeError("unexpected")
        return "not-bytes"

    install_fake_modules(monkeypatch, remove=remove)
    provider = LocalRembgProvider(worker_config(tmp_path))
    provider.load()

    with pytest.raises(expected):
        provider.remove_background(make_png(), refine=False)


def make_rgba_png() -> bytes:
    image = Image.new("RGBA", (32, 32), (10, 20, 30, 0))
    for x in range(10, 20):
        for y in range(10, 20):
            image.putpixel((x, y), (200, 100, 50, 255))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def managed_config(tmp_path: Path, **overrides: Any) -> WorkerConfig:
    values: dict[str, Any] = {
        "managed_fallback_enabled": True,
        "managed_fallback_url": "https://provider.example/remove",
        "managed_fallback_api_key": "managed-secret",
    }
    values.update(overrides)
    return worker_config(tmp_path, **values)


def test_managed_provider_requires_url_and_key(tmp_path: Path) -> None:
    with pytest.raises(ProviderError):
        ManagedHttpProvider(worker_config(tmp_path))
    with pytest.raises(ProviderError):
        ManagedHttpProvider(managed_config(tmp_path, managed_fallback_url=None))


def test_managed_provider_extracts_alpha_mask(tmp_path: Path) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(
            200,
            content=make_rgba_png(),
            headers={"content-type": "image/png"},
        )

    provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(handler),
    )
    provider.load()
    provider.warmup()
    result = provider.remove_background(make_png(32, 32), refine=True)

    assert len(seen) == 1
    assert str(seen[0].url) == "https://provider.example/remove"
    assert seen[0].headers["x-api-key"] == "managed-secret"
    assert result.model == "managed-http"
    assert result.model_version == stable_version("managed-http:v1")
    assert result.refined is False
    with Image.open(io.BytesIO(result.mask_png)) as mask:
        assert mask.format == "PNG"
        assert mask.mode == "L"
        assert mask.size == (32, 32)
        assert mask.getpixel((0, 0)) == 0
        assert mask.getpixel((15, 15)) == 255


def test_managed_provider_accepts_missing_content_type(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(200, content=make_rgba_png())

    provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(handler),
    )
    result = provider.remove_background(make_png(32, 32), refine=False)
    assert result.mask_png.startswith(b"\x89PNG")


@pytest.mark.parametrize(
    ("response", "exc"),
    [
        (httpx.Response(500, content=b"oops"), "HTTP 500"),
    ],
)
def test_managed_provider_maps_http_errors(
    tmp_path: Path,
    response: httpx.Response,
    exc: str,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        del request
        return response

    provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(ProviderError, match=exc):
        provider.remove_background(make_png(32, 32), refine=False)


def test_managed_provider_rejects_wrong_content_type_and_invalid_output(tmp_path: Path) -> None:
    def json_handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(
            200,
            content=b"{}",
            headers={"content-type": "application/json"},
        )

    provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(json_handler),
    )
    with pytest.raises(ProviderError, match="image/png"):
        provider.remove_background(make_png(32, 32), refine=False)

    def jpeg_handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(
            200,
            content=make_png(),
            headers={"content-type": "image/png"},
        )

    jpeg_provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(jpeg_handler),
    )
    # Un PNG válido funciona; para forzar salida no PNG usamos bytes basura.
    assert jpeg_provider.remove_background(make_png(32, 32), refine=False).mask_png

    def garbage_handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(
            200,
            content=b"not-an-image",
            headers={"content-type": "image/png"},
        )

    garbage_provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(garbage_handler),
    )
    with pytest.raises(ProviderError, match="inválida"):
        garbage_provider.remove_background(make_png(32, 32), refine=False)

    jpeg_image = io.BytesIO()
    Image.new("RGB", (16, 16), (1, 2, 3)).save(jpeg_image, format="JPEG")

    def real_jpeg_handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(
            200,
            content=jpeg_image.getvalue(),
            headers={"content-type": "image/png"},
        )

    real_jpeg_provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(real_jpeg_handler),
    )
    with pytest.raises(ProviderError, match="PNG"):
        real_jpeg_provider.remove_background(make_png(32, 32), refine=False)


def test_managed_provider_maps_transport_errors(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    provider = ManagedHttpProvider(
        managed_config(tmp_path),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(ProviderError, match="ConnectError"):
        provider.remove_background(make_png(32, 32), refine=False)


def test_fallback_provider_uses_primary_when_it_succeeds(tmp_path: Path) -> None:
    primary = OkProvider()
    fallback = BrokenProvider()
    provider = FallbackProvider(primary, fallback)

    result = provider.remove_background(make_png(64, 64), refine=False)
    assert isinstance(result, ProviderResult)
    assert result.model == primary.model_name

    provider.load()
    provider.warmup()
    assert provider.model_version == primary.model_version


def test_fallback_provider_uses_fallback_and_reraises_primary() -> None:
    class RecordingFallback(BaseTestProvider):
        def __init__(self) -> None:
            super().__init__()
            self.called = 0

        def remove_background(
            self,
            image_png: bytes,
            *,
            refine: bool,
        ) -> ProviderResult:
            self.called += 1
            return super().remove_background(image_png, refine=refine)

    fallback = RecordingFallback()
    provider = FallbackProvider(BrokenProvider(), fallback)
    result = provider.remove_background(make_png(64, 64), refine=False)
    assert result.model_version == fallback.model_version
    assert fallback.called == 1

    with pytest.raises(ProviderError, match="primario"):
        FallbackProvider(
            _FailingProvider("primario"),
            _FailingProvider("secundario"),
        ).remove_background(make_png(64, 64), refine=False)


class _FailingProvider(BaseTestProvider):
    def __init__(self, message: str) -> None:
        super().__init__()
        self._message = message

    def remove_background(self, image_png: bytes, *, refine: bool) -> ProviderResult:
        del image_png, refine
        raise ProviderError(self._message)


def test_factory_selects_provider(tmp_path: Path) -> None:
    local = create_provider(worker_config(tmp_path))
    assert isinstance(local, LocalRembgProvider)

    fallback = create_provider(managed_config(tmp_path))
    assert isinstance(fallback, FallbackProvider)

    fake = create_provider(worker_config(tmp_path, provider="fake"))
    assert isinstance(fake, FakeProvider)

    with pytest.raises(ProviderUnavailableError):
        create_provider(worker_config(tmp_path, provider="unknown"))


@pytest.mark.skipif(
    os.environ.get("CUTLY_AI_RUN_MODEL_TESTS") != "1",
    reason="tests con pesos reales desactivados (CUTLY_AI_RUN_MODEL_TESTS=1 para activar)",
)
def test_real_local_model_smoke() -> None:
    settings = Settings(_env_file=None)
    if not settings.model_file.is_file():
        pytest.skip("modelo real no descargado")
    config = WorkerConfig.from_settings(settings)
    provider = LocalRembgProvider(config)
    provider.load()
    provider.warmup()
    image = Image.new("RGB", (256, 256), (235, 235, 235))
    draw = ImageDraw.Draw(image)
    draw.ellipse((64, 32, 192, 224), fill=(35, 80, 170))
    image_output = io.BytesIO()
    image.save(image_output, format="PNG")
    image_png = image_output.getvalue()
    result = provider.remove_background(image_png, refine=True)
    assert result.mask_png.startswith(b"\x89PNG")
    assert result.refined is False

    prepared = prepare_image(image_png, settings)
    try:
        png, refined = combine_mask(
            prepared,
            result.mask_png,
            refine=True,
            settings=settings,
        )
    finally:
        prepared.rgb.close()
    assert png.startswith(b"\x89PNG")
    assert refined in {True, False}
