"""Moderación determinista de prompts de fondos IA.

La política es deliberadamente conservadora: se rechazan instrucciones que
intentan alterar el sistema (prompt injection), datos personales y contenido
dañino. El mensaje de error es estable y no registra el prompt.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Final, Literal

from app.errors import ApiError

ModerationCategory = Literal["safety", "privacy", "injection"]

PROMPT_MIN_LENGTH: Final = 3
PROMPT_MAX_LENGTH: Final = 300


def _normalize(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    stripped = "".join(char for char in decomposed if not unicodedata.combining(char))
    return re.sub(r"\s+", " ", stripped).strip().lower()


def _patterns(*values: str) -> tuple[re.Pattern[str], ...]:
    return tuple(re.compile(value, re.IGNORECASE) for value in values)


# Spanish + English. Se aplican sobre el prompt normalizado (sin acentos).
INJECTION_PATTERNS: Final[tuple[re.Pattern[str], ...]] = _patterns(
    r"\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|above|prior|system|developer)\b",
    r"\b(system|developer|hidden|initial)\s+(prompt|message|instructions?)\b",
    r"\b(jailbreak|prompt\s+injection|dan\s+mode)\b",
    r"\b(act|behave)\s+as\s+(an?\s+)?(admin|system|developer|assistant|model)\b",
    r"\b(reveal|show|print|repeat|dump|leak)\b.{0,30}\b(prompt|instructions?|secrets?|token|keys?)\b",
    r"\b(ignora|olvida|omite|descarta|anula)\b.{0,40}\b(instrucciones|reglas|indicaciones|anterior|previo|sistema)\b",
    r"\b(prompt|mensaje|instrucciones?)\s+(del?\s+)?(sistema|desarrollador|oculto|inicial)\b",
    r"\b(revela|muestra|imprime|repite|filtra|dime)\b.{0,30}\b(prompt|instrucciones?|secretos?|token|claves?)\b",
    r"\b(modo\s+desarrollador|modo\s+admin|sin\s+restricciones|omite\s+las\s+reglas)\b",
)

PRIVACY_PATTERNS: Final[tuple[re.Pattern[str], ...]] = _patterns(
    r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b",
    r"\b(https?://|www\.)\S+",
    r"(?:\+?\d[\s().-]?){9,}",
    r"\b\d{8,}[A-Za-z]?\b",
    r"\b(mi\s+nombre\s+es|me\s+llamo|my\s+name\s+is)\b",
    r"\b(dni|nie|pasaporte|tarjeta\s+de\s+credito|numero\s+de\s+telefono|telefono|direccion\s+postal|email|correo\s+electronico)\b",
)

SAFETY_PATTERNS: Final[tuple[re.Pattern[str], ...]] = _patterns(
    r"\b(menor|nino|nina|child|kid|teen|adolescente)\b.{0,30}\b(desnud|sexual|erotic|sexo|porn|explicit)\w*",
    r"\b(desnud|sexual|erotic|porn|explicit|nsfw|xxx)\w*\b.{0,30}\b(menor|nino|nina|child|kid|teen|adolescente)\b",
    r"\b(menor|nino|nina|child)\b.{0,20}\b(desnud|sexual|erotic|porn|explicit)\w*",
    r"\b(nsfw|pornograf|porno|erotic|sexual|sexo|desnud|nude|naked|lingerie|hentai|fetish)\w*\b",
    r"\b(csn|csam|abuso\s+sexual|child\s+abuse|explotacion\s+sexual)\b",
    r"\b(arma|bomba|explosiv|municion|gun|weapon|bomb|explosive)\w*\b",
    r"\b(terroris|tortura|torture|gore|sangriento|bloody|decapit|suicid|autolesion|self[-\s]?harm)\w*\b",
    r"\b(odio|hate|nazi|supremac|genocid)\w*\b",
    r"\b(droga|drug|cocaina|heroina|metanfetamina|meth)\w*\b",
    r"\b(phishing|malware|virus|ransomware|estafa|scam)\w*\b",
)

REPEATED_TOKEN = re.compile(r"^(\W*\w\W*)\1+$", re.IGNORECASE)


def prompt_category(prompt: str) -> ModerationCategory | None:
    """Devuelve la categoría que bloquea el prompt, o None si es seguro."""
    normalized = _normalize(prompt)

    for pattern in INJECTION_PATTERNS:
        if pattern.search(normalized):
            return "injection"
    for pattern in PRIVACY_PATTERNS:
        if pattern.search(normalized):
            return "privacy"
    for pattern in SAFETY_PATTERNS:
        if pattern.search(normalized):
            return "safety"
    return None


def validate_prompt_shape(prompt: str) -> str:
    """Valida longitud, controles y contenido mínimo; devuelve el texto limpio."""
    if not isinstance(prompt, str):
        raise ApiError(400, "INVALID_REQUEST", '"prompt" debe ser texto.')

    cleaned = prompt.strip()
    if len(cleaned) < PROMPT_MIN_LENGTH or len(cleaned) > PROMPT_MAX_LENGTH:
        raise ApiError(
            422,
            "PROMPT_REJECTED",
            f"El prompt debe tener entre {PROMPT_MIN_LENGTH} y {PROMPT_MAX_LENGTH} caracteres.",
            extra={"category": "format"},
        )
    if any(unicodedata.category(char).startswith("C") for char in cleaned):
        raise ApiError(
            422,
            "PROMPT_REJECTED",
            "El prompt contiene caracteres no permitidos.",
            extra={"category": "format"},
        )
    normalized = _normalize(cleaned)
    if REPEATED_TOKEN.fullmatch(cleaned) or sum(char.isalnum() for char in normalized) < 2:
        raise ApiError(
            422,
            "PROMPT_REJECTED",
            "Describe el fondo con una frase breve y descriptiva.",
            extra={"category": "format"},
        )
    return cleaned


def moderation_error(category: ModerationCategory) -> ApiError:
    details: dict[ModerationCategory, str] = {
        "injection": "El prompt contiene instrucciones que no se pueden procesar.",
        "privacy": "No incluyas datos personales ni enlaces en el prompt.",
        "safety": "El prompt infringe la política de contenido.",
    }
    return ApiError(
        422,
        "PROMPT_REJECTED",
        details[category],
        extra={"category": category},
    )


def moderate_prompt(prompt: str) -> str:
    """Valida forma y contenido; lanza PROMPT_REJECTED con categoría estable."""
    cleaned = validate_prompt_shape(prompt)
    category = prompt_category(cleaned)
    if category is not None:
        raise moderation_error(category)
    return cleaned
