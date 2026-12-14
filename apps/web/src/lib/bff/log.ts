/**
 * Logs estructurados del BFF sin PII (F07).
 *
 * Se descartan claves sensibles (IP, nombre de archivo, imagen, base64, cookies,
 * tokens) y se truncan cadenas largas. La imagen y su contenido nunca llegan a
 * un log.
 */

const FORBIDDEN_KEY =
  /(^|_)(ip|filename|file_name|image|body|base64|cookie|authorization|token|secret|session|sid)(_|$)|^(clientIp|sessionId)$/i;

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > 3) {
    return "[truncated]";
  }
  if (typeof value === "string") {
    return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (FORBIDDEN_KEY.test(key)) {
        continue;
      }
      result[key] = sanitizeValue(entry, depth + 1);
    }
    return result;
  }

  return String(value);
}

export function sanitizeLogFields(fields: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(fields)) {
    if (FORBIDDEN_KEY.test(key)) {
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
