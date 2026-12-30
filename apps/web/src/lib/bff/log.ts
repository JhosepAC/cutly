/**
 * Logs estructurados del BFF sin PII (F07/F15).
 *
 * Se descartan claves sensibles (IP, nombre de archivo, imagen, base64, cookies,
 * tokens, sesión, email/teléfono) en cualquier nivel y se limpian valores con
 * PII embebida (IPs, emails, tokens Bearer, data URLs, blobs largos). La imagen
 * y su contenido nunca llegan a un log. Las cadenas se truncan a 200 caracteres.
 */

const FORBIDDEN_TOKENS = new Set([
  "ip",
  "clientip",
  "remoteip",
  "userip",
  "ipaddress",
  "filename",
  "image",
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
  "user_agent",
]);

const FORBIDDEN_FRAGMENTS = [
  "api_key",
  "apikey",
  "image",
  "token",
  "secret",
  "cookie",
  "authorization",
  "base64",
  "payload",
  "filename",
  "password",
  "forwarded",
];

const MAX_DEPTH = 3;
const MAX_STRING_LENGTH = 200;
const MAX_OBJECT_KEYS = 50;
const MAX_ARRAY_ITEMS = 20;

function normalizeKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function isForbiddenKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (normalized === "") {
    return false;
  }
  if (FORBIDDEN_TOKENS.has(normalized) || FORBIDDEN_TOKENS.has(normalized.replace(/_/g, ""))) {
    return true;
  }
  if (FORBIDDEN_FRAGMENTS.some((fragment) => normalized.includes(fragment))) {
    return true;
  }
  return normalized.split("_").some((token) => FORBIDDEN_TOKENS.has(token));
}

function scrubString(value: string): string {
  return value
    .replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, "[redacted-image]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[redacted-ip]")
    .replace(/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{0,4}\b/gi, "[redacted-ip]")
    .replace(
      /(?=[A-Za-z0-9+/]*[A-Z])(?=[A-Za-z0-9+/]*[a-z])(?=[A-Za-z0-9+/]*\d)[A-Za-z0-9+/]{80,}={0,2}/g,
      "[redacted-blob]",
    );
}

function sanitizeString(value: string): string {
  const scrubbed = scrubString(value);
  return scrubbed.length > MAX_STRING_LENGTH
    ? `${scrubbed.slice(0, MAX_STRING_LENGTH)}…`
    : scrubbed;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) {
    return "[truncated]";
  }
  if (typeof value === "string") {
    return sanitizeString(value);
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === "boolean" || value === null) {
    return value;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
    return "[binary]";
  }
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    let included = 0;
    for (const [key, entry] of Object.entries(value)) {
      if (isForbiddenKey(key)) {
        continue;
      }
      if (included >= MAX_OBJECT_KEYS) {
        break;
      }
      result[key] = sanitizeValue(entry, depth + 1);
      included += 1;
    }
    return result;
  }

  return sanitizeString(String(value));
}

export function sanitizeLogFields(fields: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(fields)) {
    if (isForbiddenKey(key)) {
      continue;
    }
    result[key] = sanitizeValue(value, 0);
  }

  return result;
}

export function logApiEvent(
  event: string,
  fields: Record<string, unknown>,
  sink: (line: string) => void = console.info,
): void {
  sink(
    JSON.stringify({
      level: "info",
      event,
      ...sanitizeLogFields(fields),
    }),
  );
}
