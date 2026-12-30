"""Middleware de request ID, cabeceras de seguridad, métricas y logs."""

from __future__ import annotations

import json
import logging
import re
import secrets
import time
from typing import Any, cast

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.errors import problem_payload
from app.logging_config import log_event

logger = logging.getLogger("cutly_ai.http")

_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_API_CONTENT_SECURITY_POLICY = (
    b"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
)
_SECURITY_HEADERS: list[tuple[bytes, bytes]] = [
    (b"x-content-type-options", b"nosniff"),
    (b"cache-control", b"no-store"),
    (b"referrer-policy", b"no-referrer"),
    (b"x-frame-options", b"DENY"),
    (
        b"permissions-policy",
        b"camera=(), microphone=(), geolocation=(), payment=(), usb=(), "
        b"bluetooth=(), browsing-topics=()",
    ),
    (b"cross-origin-opener-policy", b"same-origin"),
    (b"cross-origin-resource-policy", b"same-origin"),
    (b"content-security-policy", _API_CONTENT_SECURITY_POLICY),
]


def sanitize_request_id(raw: str | None) -> str:
    if raw and _REQUEST_ID_RE.fullmatch(raw):
        return raw
    return f"req_{secrets.token_hex(13)}"


def _header(scope: Scope, name: bytes) -> str | None:
    for key, value in scope.get("headers", []):
        if key.lower() == name:
            return cast(str, value.decode("latin-1"))
    return None


class RequestContextMiddleware:
    """Inyecta `X-Request-Id`, registra métricas/logs y normaliza errores 500."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        state: dict[str, Any] = scope.setdefault("state", {})
        request_id = sanitize_request_id(_header(scope, b"x-request-id"))
        state["request_id"] = request_id
        started = time.perf_counter()
        response_started = False
        status_code = 500
        is_inference = (
            scope.get("method") == "POST" and scope.get("path") == "/v1/remove-background"
        )

        async def send_wrapper(message: Message) -> None:
            nonlocal response_started, status_code
            if message["type"] == "http.response.start":
                response_started = True
                status_code = int(message["status"])
                headers = list(message.get("headers", []))
                existing = {key.lower() for key, _ in headers}
                if b"x-request-id" not in existing:
                    headers.append((b"x-request-id", request_id.encode("latin-1")))
                for key, value in _SECURITY_HEADERS:
                    if key not in existing:
                        headers.append((key, value))
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            logger.exception(
                "unhandled_error",
                extra={"fields": {"request_id": request_id, "path": scope.get("path")}},
            )
            state["problem_code"] = "INTERNAL_ERROR"
            if not response_started:
                body = json.dumps(
                    problem_payload(
                        status=500,
                        code="INTERNAL_ERROR",
                        detail="Error interno del servicio de IA.",
                        request_id=request_id,
                    )
                ).encode("utf-8")
                await send(
                    {
                        "type": "http.response.start",
                        "status": 500,
                        "headers": [
                            (b"content-type", b"application/problem+json"),
                            (b"content-length", str(len(body)).encode("ascii")),
                            (b"x-request-id", request_id.encode("latin-1")),
                            *_SECURITY_HEADERS,
                        ],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                status_code = 500
            else:
                raise
        finally:
            elapsed = time.perf_counter() - started
            if is_inference:
                status = status_code
                default_code = "OK" if status < 400 else "INTERNAL_ERROR"
                code = str(state.get("problem_code") or default_code)
                app_obj = scope.get("app")
                metrics_obj = getattr(getattr(app_obj, "state", None), "metrics", None)
                if metrics_obj is not None:
                    metrics_obj.record_request(status, code, elapsed)
                log_event(
                    logger,
                    "inference_request",
                    request_id=request_id,
                    status=status,
                    code=code,
                    durationMs=round(elapsed * 1000),
                )
