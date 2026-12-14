/**
 * Extracción de la IP de cliente para el rate limit (F07).
 *
 * La IP nunca se registra ni se usa como clave en claro: el llamador la hashea
 * antes de guardarla (`hashRateLimitKey`).
 */

const FORWARDED_HEADERS = ["cf-connecting-ip", "x-real-ip", "x-forwarded-for"] as const;

export function clientIp(headers: Headers): string {
  for (const name of FORWARDED_HEADERS) {
    const raw = headers.get(name);
    if (!raw) {
      continue;
    }

    for (const part of raw.split(",")) {
      const candidate = part.trim();
      if (candidate) {
        return candidate;
      }
    }
  }

  return "unknown";
}
