import pytest
from pydantic import ValidationError

from app.config import KNOWN_MODEL_SHA256, Settings


def test_defaults_are_safe() -> None:
    settings = Settings(_env_file=None)

    assert settings.service_name == "cutly-ai"
    assert settings.environment == "development"
    assert settings.service_token is None
    assert settings.provider == "local"
    assert settings.model_name == "isnet-general-use"
    assert settings.effective_model_sha256 == KNOWN_MODEL_SHA256["isnet-general-use"]
    assert settings.max_upload_bytes == 6 * 1024 * 1024
    assert settings.max_body_bytes == 6 * 1024 * 1024 + 64 * 1024
    assert settings.max_input_pixels == 20_000_000
    assert settings.min_dimension == 64
    assert settings.max_edge == 2048
    assert settings.concurrency_slots == 1
    assert settings.queue_max_wait_seconds == 2.0
    assert settings.queue_max_size == 8
    assert settings.inference_timeout_seconds == 60.0
    assert settings.mask_min_coverage == 0.005
    assert settings.mask_max_coverage == 0.99
    assert settings.mask_min_significant_fraction == 0.0005
    assert settings.mask_max_components == 128
    assert settings.managed_fallback_enabled is False
    assert settings.cors_origin_list == []
    assert (
        settings.model_file
        == settings.rembg_home / "models" / "isnet-general-use" / "isnet-general-use.onnx"
    )


def test_rejects_short_service_token() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, service_token="short")


def test_reads_prefixed_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CUTLY_AI_SERVICE_TOKEN", "0123456789abcdef")

    settings = Settings(_env_file=None)

    assert settings.service_token == "0123456789abcdef"


def test_normalizes_model_sha256() -> None:
    digest = "A" * 64
    settings = Settings(_env_file=None, model_sha256=f"  {digest}  ")
    assert settings.model_sha256 == "a" * 64
    assert settings.effective_model_sha256 == "a" * 64

    with pytest.raises(ValidationError):
        Settings(_env_file=None, model_sha256="xyz")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, model_sha256="g" * 64)


def test_cors_origins_are_parsed_and_wildcard_rejected() -> None:
    settings = Settings(_env_file=None, cors_origins="https://a.example, , https://b.example")
    assert settings.cors_origin_list == ["https://a.example", "https://b.example"]

    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins="*")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins="https://*.example")


def test_managed_fallback_requires_url_and_api_key() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, managed_fallback_enabled=True)
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            managed_fallback_enabled=True,
            managed_fallback_url="https://provider.example/remove",
        )
    settings = Settings(
        _env_file=None,
        managed_fallback_enabled=True,
        managed_fallback_url="https://provider.example/remove",
        managed_fallback_api_key="key",
    )
    assert settings.managed_fallback_enabled is True


def test_production_requires_long_token_and_real_provider() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="production", provider="local")
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            provider="local",
            service_token="too-short",
        )
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            provider="fake",
            service_token="x" * 32,
        )
    settings = Settings(
        _env_file=None,
        environment="production",
        provider="local",
        service_token="x" * 32,
    )
    assert settings.environment == "production"


def test_boundary_limits_are_validated() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, max_edge=256)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, max_edge=4096)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, concurrency_slots=0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, concurrency_slots=9)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, queue_max_wait_seconds=-0.1)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, queue_max_wait_seconds=30.1)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, queue_max_size=-1)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, queue_max_size=129)
    assert Settings(_env_file=None, queue_max_wait_seconds=0.0).queue_max_wait_seconds == 0.0
    assert Settings(_env_file=None, queue_max_size=0).queue_max_size == 0
    with pytest.raises(ValidationError):
        Settings(_env_file=None, inference_timeout_seconds=0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, onnx_threads=0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, mask_min_significant_fraction=0.0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, mask_min_significant_fraction=1.0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, mask_max_components=0)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, mask_max_components=1025)
