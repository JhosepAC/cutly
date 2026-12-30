"""Logs estructurados sin imágenes ni PII (F08/F15)."""

from __future__ import annotations

import json
import logging
import re
import sys
from datetime import UTC, datetime
from typing import Any, cast

# Claves que nunca deben aparecer en un log, aunque se pasen por error.
_FORBIDDEN_TOKENS = {
    "ip",
    "clientip",
    "remoteip",
    "userip",
    "ipaddress",
    "filename",
    "image",
    "mask",
    "bytes",
    "body",
    "payload",
    "base64",
    "cookie",
    "authorization",
    "token",
    "secret",
    "session",
    "sid",
    "password",
    "email",
    "e_mail",
    "phone",
    "telefono",
    "forwarded",
    "useragent",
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
    "password",
    "api_key",
    "apikey",
    "forwarded",
)

_MAX_DEPTH = 3
_MAX_STRING_LENGTH = 200
_MAX_OBJECT_KEYS = 50
_MAX_ARRAY_ITEMS = 20

_CAMEL_BOUNDARY_RE = re.compile(r"([a-z0-9])([A-Z])")
_NON_ALNUM_RE = re.compile(r"[^A-Za-z0-9]+")

_DATA_IMAGE_RE = re.compile(r"data:image/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+", re.IGNORECASE)
_BEARER_RE = re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]+", re.IGNORECASE)
_EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
_IPV4_RE = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
_IPV6_RE = re.compile(r"\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{0,4}\b", re.IGNORECASE)
_BASE64_BLOB_RE = re.compile(
    r"(?=[A-Za-z0-9+/]*[A-Z])(?=[A-Za-z0-9+/]*[a-z])(?=[A-Za-z0-9+/]*\d)"
    r"[A-Za-z0-9+/]{80,}={0,2}"
)


def _normalize_key(key: str) -> str:
    value = _CAMEL_BOUNDARY_RE.sub(r"\1_\2", key)
    return _NON_ALNUM_RE.sub("_", value).strip("_").lower()


def _is_forbidden_key(key: str) -> bool:
    normalized = _normalize_key(key)
    if not normalized:
        return False
    if normalized in _FORBIDDEN_TOKENS or normalized.replace("_", "") in _FORBIDDEN_TOKENS:
        return True
    if any(fragment in normalized for fragment in _FORBIDDEN_FRAGMENTS):
        return True
    return any(token in _FORBIDDEN_TOKENS for token in normalized.split("_"))


def _scrub_text(value: str) -> str:
    value = _DATA_IMAGE_RE.sub("[redacted-image]", value)
    value = _BEARER_RE.sub("Bearer [redacted]", value)
    value = _EMAIL_RE.sub("[redacted-email]", value)
    value = _IPV4_RE.sub("[redacted-ip]", value)
    value = _IPV6_RE.sub("[redacted-ip]", value)
    return _BASE64_BLOB_RE.sub("[redacted-blob]", value)


def _sanitize_value(value: Any, depth: int = 0) -> Any:
    if depth > _MAX_DEPTH:
        return "[truncated]"
    if isinstance(value, str):
        return _scrub_text(value)[:_MAX_STRING_LENGTH]
    if isinstance(value, bool | int | float) or value is None:
        return value
    if isinstance(value, bytes | bytearray | memoryview):
        return "[binary]"
    if isinstance(value, dict):
        clean: dict[str, Any] = {}
        for key, entry in value.items():
            if len(clean) >= _MAX_OBJECT_KEYS:
                break
            key_text = str(key)
            if _is_forbidden_key(key_text):
                continue
            clean[key_text] = _sanitize_value(entry, depth + 1)
        return clean
    if isinstance(value, list | tuple):
        return [_sanitize_value(item, depth + 1) for item in list(value)[:_MAX_ARRAY_ITEMS]]
    return _scrub_text(str(value))[:_MAX_STRING_LENGTH]


def _sanitize(fields: dict[str, Any]) -> dict[str, Any]:
    return cast(dict[str, Any], _sanitize_value(fields, 0))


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
            payload["exception"] = _scrub_text(self.formatException(record.exc_info))[:2000]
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
