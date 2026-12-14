/**
 * `GET /api/v1/session` (F07).
 *
 * Bootstrap de la sesión anónima y del token CSRF. Es un GET idempotente: si
 * las cookies existentes son válidas se reutilizan; si no, se emiten nuevas.
 * El token CSRF se devuelve en JSON porque el cliente debe enviarlo en
 * `X-CSRF-Token` en cada mutación.
 */

import { logApiEvent } from "@/lib/bff/log";
import { problemResponse } from "@/lib/bff/problem";
import { createRequestId } from "@/lib/bff/request-id";
import { securityHeaders } from "@/lib/bff/security-headers";
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  createCsrfToken,
  csrfCookie,
  readCookie,
  resolveSession,
  sessionCookie,
  secureCookiesFor,
  verifyCsrfToken,
} from "@/lib/bff/session";
import { getCsrfSecret, getSessionSecret } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request): Response {
  const requestId = createRequestId();
  const startedAt = performance.now();
  const secureCookies = secureCookiesFor(request.url, request.headers.get("x-forwarded-proto"));

  try {
    const cookies = request.headers.get("cookie");
    const sessionSecret = getSessionSecret();
    const csrfSecret = getCsrfSecret();
    const { session, isNew } = resolveSession(cookies, sessionSecret);
    const currentCsrf = readCookie(cookies, CSRF_COOKIE);
    const csrfIsValid = !isNew && verifyCsrfToken(currentCsrf, csrfSecret);
    const csrf = csrfIsValid && currentCsrf ? currentCsrf : createCsrfToken(csrfSecret).value;

    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
      ...securityHeaders(),
    });

    if (isNew) {
      headers.append("Set-Cookie", sessionCookie(session, secureCookies));
    }
    if (!csrfIsValid) {
      headers.append(
        "Set-Cookie",
        csrfCookie(
          { value: csrf, issuedAt: session.issuedAt, expiresAt: session.expiresAt },
          secureCookies,
        ),
      );
    }

    logApiEvent("session_bootstrap", {
      requestId,
      status: 200,
      durationMs: Math.round(performance.now() - startedAt),
      newSession: isNew,
      newCsrf: !csrfIsValid,
    });

    return new Response(
      JSON.stringify({
        session: {
          cookieName: SESSION_COOKIE,
          expiresAt: new Date(session.expiresAt).toISOString(),
        },
        csrf: {
          cookieName: CSRF_COOKIE,
          token: csrf,
        },
      }),
      { status: 200, headers },
    );
  } catch (cause) {
    logApiEvent("session_bootstrap_error", {
      requestId,
      status: 500,
      durationMs: Math.round(performance.now() - startedAt),
      errorName: cause instanceof Error ? cause.name : "unknown",
    });

    return problemResponse("INTERNAL_ERROR", {
      requestId,
      instance: new URL(request.url).pathname,
    });
  }
}
