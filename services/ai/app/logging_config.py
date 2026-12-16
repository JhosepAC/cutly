"""Logs estructurados sin imágenes ni PII."""

from __future__ import annotations

import json
import logging
import sys
from datetime import UTC, datetime
from typing import Any

# Claves que nunca deben aparecer en un log, aunque se pasen por error.
_FORBIDDEN_KEYS = {
    "image",
    "image_png",
    "mask_png",
    "bytes",
    "body",
    "payload",
    "base64",
    "filename",
    "file_name",
    "authorization",
    "token",
    "service_token",
    "api_key",
    "cookie",
    "ip",
    "client_ip",
    "clientip",
    "remote_ip",
    "remoteip",
    "user_ip",
    "userip",
    "ip_address",
    "ipaddress",
}

_FORBIDDEN_FRAGMENTS = (
    "image",
    "mask",
    "token",
    "secret",
    "authorization",
    "cookie",
    "base64",
    "payload",
    "filename",
    "file_name",
    "password",
    "api_key",
)


def _sanitize(fields: dict[str, Any]) -> dict[str, Any]:
    clean: dict[str, Any] = {}
    for key, value in fields.items():
        lowered = key.lower()
        if lowered in _FORBIDDEN_KEYS or any(
            fragment in lowered for fragment in _FORBIDDEN_FRAGMENTS
        ):
            continue
        if isinstance(value, str):
            clean[key] = value[:200]
        elif isinstance(value, bool | int | float | type(None)):
            clean[key] = value
        else:
            clean[key] = str(value)[:200]
    return clean


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname.lower(),
            "logger": record.name,
            "event": record.getMessage(),
        }
        extra = getattr(record, "fields", None)
        if isinstance(extra, dict):
            payload.update(_sanitize(extra))
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)[:2000]
        return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def configure_logging(level: str = "INFO") -> None:
    root = logging.getLogger("cutly_ai")
    root.setLevel(level)
    root.propagate = False
    if not root.handlers:
        handler = logging.StreamHandler(sys.stderr)
        handler.setFormatter(JsonFormatter())
        root.addHandler(handler)


def log_event(logger: logging.Logger, event: str, level: int = logging.INFO, **fields: Any) -> None:
    logger.log(level, event, extra={"fields": _sanitize(fields)})
