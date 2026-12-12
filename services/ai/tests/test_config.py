import pytest
from pydantic import ValidationError

from app.config import Settings


def test_defaults_are_safe() -> None:
    settings = Settings(_env_file=None)

    assert settings.service_name == "cutly-ai"
    assert settings.environment == "development"
    assert settings.service_token is None


def test_rejects_short_service_token() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, service_token="short")


def test_reads_prefixed_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CUTLY_AI_SERVICE_TOKEN", "0123456789abcdef")

    settings = Settings(_env_file=None)

    assert settings.service_token == "0123456789abcdef"
