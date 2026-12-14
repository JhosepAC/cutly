/**
 * Sesión anónima y CSRF del BFF (F07).
 *
 * - `cutly_sid` es un identificador aleatorio de 256 bits firmado con
 *   HMAC-SHA256; incluye la fecha de emisión para que expire aunque el cliente
 *   conserve el valor.
 * - `cutly_csrf` es un token aleatorio firmado y legible por JavaScript; la
 *   cabecera `X-CSRF-Token` debe coincidir (double-submit).
 * - Ninguna cookie contiene PII, IP ni contadores.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "cutly_sid";
export const CSRF_COOKIE = "cutly_csrf";
export const SESSION_MAX_AGE_SECONDS = 86_400;
export const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1_000;
const TOKEN_BYTES = 32;
const CLOCK_SKEW_MS = 60_000;

function randomToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export interface Session {
  readonly id: string;
  readonly value: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

function signedSession(id: string, issuedAt: number, secret: string): Session {
  const value = `${id}.${issuedAt}.${sign(secret, `${id}.${issuedAt}`)}`;

  return {
    id,
    value,
    issuedAt,
    expiresAt: issuedAt + SESSION_MAX_AGE_MS,
  };
}

export function createSession(secret: string, now: number = Date.now()): Session {
  return signedSession(randomToken(), Math.trunc(now), secret);
}

export interface VerifiedSession {
  readonly id: string;
  readonly issuedAt: number;
}

export function verifySession(
  value: string,
  secret: string,
  now: number = Date.now(),
): VerifiedSession | null {
  const [id, issuedAtRaw, signature] = value.split(".");
  if (!id || !issuedAtRaw || !signature) {
    return null;
  }

  const issuedAt = Number(issuedAtRaw);
  if (!Number.isSafeInteger(issuedAt)) {
    return null;
  }
  if (issuedAt > now + CLOCK_SKEW_MS || now - issuedAt > SESSION_MAX_AGE_MS) {
    return null;
  }

  const expected = sign(secret, `${id}.${issuedAtRaw}`);
  if (!constantTimeEqual(signature, expected)) {
    return null;
  }

  return { id, issuedAt };
}

export interface ResolvedSession {
  readonly session: Session;
  readonly isNew: boolean;
}

/**
 * Reutiliza la cookie si la firma y la fecha son válidas; si no, emite una
 * sesión nueva (T-22). Nunca se reutiliza un valor manipulado.
 */
export function resolveSession(
  cookieHeader: string | null,
  secret: string,
  now: number = Date.now(),
): ResolvedSession {
  const current = readCookie(cookieHeader, SESSION_COOKIE);
  if (current) {
    const verified = verifySession(current, secret, now);
    if (verified) {
      return {
        session: {
          id: verified.id,
          value: current,
          issuedAt: verified.issuedAt,
          expiresAt: verified.issuedAt + SESSION_MAX_AGE_MS,
        },
        isNew: false,
      };
    }
  }

  return { session: createSession(secret, now), isNew: true };
}

export interface CsrfToken {
  readonly value: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

export function createCsrfToken(secret: string, now: number = Date.now()): CsrfToken {
  const issuedAt = Math.trunc(now);
  const nonce = randomToken();

  return {
    value: `${nonce}.${issuedAt}.${sign(secret, `${nonce}.${issuedAt}`)}`,
    issuedAt,
    expiresAt: issuedAt + SESSION_MAX_AGE_MS,
  };
}

export function verifyCsrfToken(
  value: string | null,
  secret: string,
  now: number = Date.now(),
): boolean {
  if (!value) {
    return false;
  }

  const [nonce, issuedAtRaw, signature] = value.split(".");
  if (!nonce || !issuedAtRaw || !signature) {
    return false;
  }

  const issuedAt = Number(issuedAtRaw);
  if (!Number.isSafeInteger(issuedAt)) {
    return false;
  }
  if (issuedAt > now + CLOCK_SKEW_MS || now - issuedAt > SESSION_MAX_AGE_MS) {
    return false;
  }

  return constantTimeEqual(signature, sign(secret, `${nonce}.${issuedAtRaw}`));
}

/** Compara el token de la cabecera con la cookie en tiempo constante. */
export function csrfTokensMatch(cookieValue: string | null, headerValue: string | null): boolean {
  if (!cookieValue || !headerValue) {
    return false;
  }

  return constantTimeEqual(cookieValue, headerValue);
}

export function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) {
      continue;
    }
    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }

  return null;
}

export interface CookieOptions {
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly maxAgeSeconds?: number;
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${options.maxAgeSeconds ?? SESSION_MAX_AGE_SECONDS}`,
  ];

  if (options.httpOnly ?? false) {
    parts.push("HttpOnly");
  }
  if (options.secure ?? false) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

export function sessionCookie(session: Session, secure: boolean): string {
  return serializeCookie(SESSION_COOKIE, session.value, { httpOnly: true, secure });
}

export function csrfCookie(token: CsrfToken, secure: boolean): string {
  return serializeCookie(CSRF_COOKIE, token.value, { httpOnly: false, secure });
}

export function clearSessionCookies(secure: boolean): string[] {
  return [
    serializeCookie(SESSION_COOKIE, "", { httpOnly: true, secure, maxAgeSeconds: 0 }),
    serializeCookie(CSRF_COOKIE, "", { httpOnly: false, secure, maxAgeSeconds: 0 }),
  ];
}

/** `Secure` se activa en HTTPS directo o detrás de un proxy que lo indique. */
export function secureCookiesFor(requestUrl: string, forwardedProto: string | null): boolean {
  if (forwardedProto?.split(",")[0]?.trim().toLowerCase() === "https") {
    return true;
  }

  try {
    return new URL(requestUrl).protocol === "https:";
  } catch {
    return false;
  }
}
