"""Autenticación interna por token Bearer en tiempo constante."""

from __future__ import annotations

import hashlib
import hmac

from fastapi import Request

from app.config import Settings
from app.errors import ApiError


def _digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def token_matches(provided: str | None, expected: str | None) -> bool:
    if provided is None or expected is None:
        return False
    return hmac.compare_digest(_digest(provided), _digest(expected))


def extract_bearer_token(request: Request) -> str | None:
    header = request.headers.get("authorization")
    if not header:
        return None
    scheme, _, value = header.partition(" ")
    if scheme.lower() != "bearer":
        return None
    token = value.strip()
    return token or None


def require_service_token(request: Request) -> None:
    settings: Settings = request.app.state.settings
    provided = extract_bearer_token(request)
    if not settings.service_token:
        raise ApiError(
            503,
            "MODEL_UNAVAILABLE",
            "El servicio de IA no está configurado.",
            retry_after=10,
        )
    if not token_matches(provided, settings.service_token):
        raise ApiError(
            401,
            "UNAUTHORIZED",
            "Token de servicio ausente o inválido.",
            headers={"WWW-Authenticate": "Bearer"},
        )
