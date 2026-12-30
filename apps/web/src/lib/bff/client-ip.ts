/**
 * Extracción de la IP de cliente para el rate limit (F07/F15).
 *
 * La IP nunca se registra ni se usa como clave en claro: el llamador la hashea
 * antes de guardarla (`hashRateLimitKey`). Solo se aceptan direcciones IPv4 o
 * IPv6 válidas; cualquier cabecera manipulada o basura se ignora y se pasa a la
 * siguiente cabecera de confianza o a `"unknown"`.
 */

import { isIP } from "node:net";

const FORWARDED_HEADERS = ["cf-connecting-ip", "x-real-ip", "x-forwarded-for"] as const;
const MAX_CANDIDATE_LENGTH = 64;

function unwrapPort(candidate: string): string | null {
  if (candidate.startsWith("[")) {
    const closing = candidate.indexOf("]");
    if (closing <= 1) {
      return null;
    }
    const inside = candidate.slice(1, closing);
    const rest = candidate.slice(closing + 1);
    if (rest !== "" && !/^:\d{1,5}$/.test(rest)) {
      return null;
    }
    return inside;
  }

  const lastColon = candidate.lastIndexOf(":");
  if (lastColon > 0 && candidate.indexOf(":") === lastColon) {
    const host = candidate.slice(0, lastColon);
    const port = candidate.slice(lastColon + 1);
    if (isIP(host) === 4 && /^\d{1,5}$/.test(port)) {
      return host;
    }
  }

  return candidate;
}

function normalizeCandidate(candidate: string): string | null {
  if (candidate.length === 0 || candidate.length > MAX_CANDIDATE_LENGTH) {
    return null;
  }
  if (/[\s\p{Cc}]/u.test(candidate)) {
    return null;
  }

  const unwrapped = unwrapPort(candidate);
  if (unwrapped === null || unwrapped.length > MAX_CANDIDATE_LENGTH) {
    return null;
  }

  const version = isIP(unwrapped);
  if (version === 4) {
    return unwrapped;
  }
  if (version === 6) {
    return unwrapped.toLowerCase();
  }
  return null;
}

export function clientIp(headers: Headers): string {
  for (const name of FORWARDED_HEADERS) {
    const raw = headers.get(name);
    if (!raw) {
      continue;
    }

    for (const part of raw.split(",")) {
      const candidate = part.trim();
      if (!candidate) {
        continue;
      }
      const normalized = normalizeCandidate(candidate);
      if (normalized !== null) {
        return normalized;
      }
    }
  }

  return "unknown";
}
