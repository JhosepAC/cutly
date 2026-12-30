/**
 * `POST /api/v1/ai-backgrounds` (F11, opcional tras feature flag).
 *
 * Orden de defensa: origen → CSRF → kill switch/flag → sesión → rate limit →
 * JSON acotado → moderación → presupuesto sesión/IP → cliente de IA.
 * Devuelve PNG con divulgación y metadatos; nunca registra el prompt.
 */

import { generateAiBackground } from "@/lib/ai/backgrounds-client";
import {
  AI_BACKGROUND_ASPECT_VALUES,
  AI_BACKGROUND_MAX_BODY_BYTES,
  AI_BACKGROUND_STYLE_VALUES,
  moderateAiPrompt,
  type AiBackgroundAspectRatio,
  type AiBackgroundStyle,
} from "@/lib/ai/backgrounds-policy";
import { aiBudgetHeaders, consumeAiBackgroundBudget } from "@/lib/bff/ai-budget";
import { readBoundedBody } from "@/lib/bff/body";
import { clientIp } from "@/lib/bff/client-ip";
import { logApiEvent } from "@/lib/bff/log";
import { allowedOriginSet, checkOrigin } from "@/lib/bff/origin";
import { problemResponse, type ErrorCode } from "@/lib/bff/problem";
import { consumeRateLimit, hashRateLimitKey, rateLimitHeaders } from "@/lib/bff/rate-limit";
import { createRequestId } from "@/lib/bff/request-id";
import { securityHeaders } from "@/lib/bff/security-headers";
import {
  CSRF_COOKIE,
  csrfTokensMatch,
  readCookie,
  resolveSession,
  sessionCookie,
  secureCookiesFor,
  verifyCsrfToken,
} from "@/lib/bff/session";
import { buildAppConfig } from "@/lib/config/server";
import { getAppOrigin, getCsrfSecret, getIpHashSalt, getSessionSecret } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_FIELDS = new Set(["prompt", "style", "aspectRatio", "consent"]);

interface ParsedAiRequest {
  readonly ok: true;
  readonly prompt: string;
  readonly style: AiBackgroundStyle;
  readonly aspectRatio: AiBackgroundAspectRatio;
  readonly consent: boolean;
}

interface RejectedAiRequest {
  readonly ok: false;
  readonly code: ErrorCode;
  readonly detail: string;
}

function parsePayload(payload: unknown): ParsedAiRequest | RejectedAiRequest {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, code: "INVALID_REQUEST", detail: "El cuerpo debe ser un objeto JSON." };
  }
  const record = payload as Record<string, unknown>;
  if (Object.keys(record).some((key) => !ALLOWED_FIELDS.has(key))) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      detail: "La petición contiene campos no permitidos.",
    };
  }
  const prompt = record.prompt;
  if (typeof prompt !== "string") {
    return { ok: false, code: "INVALID_REQUEST", detail: 'Falta el campo obligatorio "prompt".' };
  }
  const styleRaw = record.style ?? "photo";
  if (typeof styleRaw !== "string" || !AI_BACKGROUND_STYLE_VALUES.includes(styleRaw)) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      detail: '"style" debe ser photo, illustration, minimal o abstract.',
    };
  }
  const aspectRaw = record.aspectRatio ?? "4:5";
  if (typeof aspectRaw !== "string" || !AI_BACKGROUND_ASPECT_VALUES.includes(aspectRaw)) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      detail: '"aspectRatio" debe ser 1:1, 4:3, 3:4, 16:9, 9:16 o 4:5.',
    };
  }
  return {
    ok: true,
    prompt,
    style: styleRaw as AiBackgroundStyle,
    aspectRatio: aspectRaw as AiBackgroundAspectRatio,
    consent: record.consent === true,
  };
}

export async function POST(request: Request): Promise<Response> {
  const requestId = createRequestId();
  const startedAt = performance.now();
  const instance = new URL(request.url).pathname;
  const secureCookies = secureCookiesFor(request.url, request.headers.get("x-forwarded-proto"));
  const newCookies: string[] = [];

  const finish = (response: Response, fields: Record<string, unknown> = {}): Response => {
    for (const cookie of newCookies) {
      response.headers.append("Set-Cookie", cookie);
    }
    logApiEvent("ai_backgrounds", {
      requestId,
      status: response.status,
      durationMs: Math.round(performance.now() - startedAt),
      ...fields,
    });
    return response;
  };

  try {
    const origin = checkOrigin({
      requestUrl: request.url,
      origin: request.headers.get("origin"),
      secFetchSite: request.headers.get("sec-fetch-site"),
      allowedOrigins: [...allowedOriginSet(request.url, getAppOrigin())],
    });
    if (!origin.ok) {
      return finish(
        problemResponse("ORIGIN_NOT_ALLOWED", {
          requestId,
          instance,
          detail: "La petición no proviene de un origen autorizado.",
        }),
      );
    }

    const csrfSecret = getCsrfSecret();
    const csrfCookieValue = readCookie(request.headers.get("cookie"), CSRF_COOKIE);
    const csrfHeaderValue = request.headers.get("x-csrf-token");
    if (
      !verifyCsrfToken(csrfCookieValue, csrfSecret) ||
      !csrfTokensMatch(csrfCookieValue, csrfHeaderValue)
    ) {
      return finish(problemResponse("CSRF_FAILED", { requestId, instance }));
    }

    // Kill switch: se evalúa en cada petición, sin redeploy.
    const config = buildAppConfig();
    if (!config.features.aiBackgrounds) {
      return finish(
        problemResponse("FEATURE_DISABLED", {
          requestId,
          instance,
          detail: "La generación de fondos por IA está desactivada.",
        }),
        { featureDisabled: true },
      );
    }

    const sessionSecret = getSessionSecret();
    const { session, isNew } = resolveSession(request.headers.get("cookie"), sessionSecret);
    if (isNew) {
      newCookies.push(sessionCookie(session, secureCookies));
    }

    const rate = consumeRateLimit({
      session: hashRateLimitKey("ai-session", session.id, sessionSecret),
      ip: hashRateLimitKey("ai-ip", clientIp(request.headers), getIpHashSalt()),
    });
    const rateHeaders = rateLimitHeaders(rate);
    if (!rate.allowed) {
      const retryAfter = rate.retryAfter ?? 60;
      return finish(
        problemResponse("RATE_LIMITED", {
          requestId,
          instance,
          detail: `Has alcanzado el límite de fondos IA. Espera ${retryAfter} segundos.`,
          retryAfter,
          headers: rateHeaders,
        }),
        {
          rateLimited: true,
          rateLimitScope: rate.scope,
          rateLimitViolations: rate.violations,
          rateLimitPenaltySeconds: rate.penaltySeconds,
          retryAfter,
        },
      );
    }

    const contentType = (request.headers.get("content-type") ?? "")
      .split(";")[0]
      ?.trim()
      .toLowerCase();
    if (contentType !== "application/json") {
      return finish(
        problemResponse("INVALID_REQUEST", {
          requestId,
          instance,
          detail: "El cuerpo debe ser application/json.",
          headers: rateHeaders,
        }),
      );
    }

    const body = await readBoundedBody(request, AI_BACKGROUND_MAX_BODY_BYTES);
    if (!body.ok) {
      return finish(
        problemResponse("INVALID_REQUEST", {
          requestId,
          instance,
          detail:
            body.reason === "too-large"
              ? "El cuerpo de la petición es demasiado grande."
              : "No pudimos leer el cuerpo de la petición.",
          headers: rateHeaders,
        }),
      );
    }

    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(body.bytes));
    } catch {
      return finish(
        problemResponse("INVALID_REQUEST", {
          requestId,
          instance,
          detail: "El JSON está mal formado.",
          headers: rateHeaders,
        }),
      );
    }

    const parsed = parsePayload(json);
    if (!parsed.ok) {
      return finish(
        problemResponse(parsed.code, {
          requestId,
          instance,
          detail: parsed.detail,
          headers: rateHeaders,
        }),
      );
    }

    if (!parsed.consent) {
      return finish(
        problemResponse("CONSENT_REQUIRED", {
          requestId,
          instance,
          headers: rateHeaders,
        }),
        { consentMissing: true },
      );
    }

    const moderation = moderateAiPrompt(parsed.prompt);
    if (!moderation.ok) {
      return finish(
        problemResponse("PROMPT_REJECTED", {
          requestId,
          instance,
          detail: moderation.detail,
          headers: rateHeaders,
          extra: { category: moderation.category },
        }),
        { moderationCategory: moderation.category },
      );
    }

    const budget = consumeAiBackgroundBudget({
      session: hashRateLimitKey("ai-budget-session", session.id, sessionSecret),
      ip: hashRateLimitKey("ai-budget-ip", clientIp(request.headers), getIpHashSalt()),
    });
    const budgetHeaders = aiBudgetHeaders(budget);
    if (!budget.allowed) {
      const retryAfter = budget.retryAfter ?? 3600;
      return finish(
        problemResponse("BUDGET_EXCEEDED", {
          requestId,
          instance,
          detail: `Se alcanzó el tope de costo de fondos IA (${budget.limitUsd.toFixed(2)} USD). Espera ${retryAfter} segundos.`,
          retryAfter,
          headers: { ...rateHeaders, ...budgetHeaders },
          extra: { budgetScope: budget.scope ?? "session", limitUsd: budget.limitUsd },
        }),
        { budgetExceeded: true, budgetScope: budget.scope ?? "session" },
      );
    }

    const ai = await generateAiBackground(
      {
        prompt: moderation.prompt,
        style: parsed.style,
        aspectRatio: parsed.aspectRatio,
        requestId,
        signal: request.signal,
      },
      {},
    );

    if (!ai.ok) {
      return finish(
        problemResponse(ai.code, {
          requestId,
          instance,
          detail: ai.detail,
          headers: { ...rateHeaders, ...budgetHeaders },
          ...(ai.retryAfter === undefined ? {} : { retryAfter: ai.retryAfter }),
          ...(ai.category === undefined ? {} : { extra: { category: ai.category } }),
        }),
        {
          providerError: true,
          style: parsed.style,
          aspectRatio: parsed.aspectRatio,
        },
      );
    }

    const headers = new Headers({
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "Content-Disposition": 'inline; filename="cutly-fondo-ia.png"',
      "X-Request-Id": requestId,
      "X-Cutly-AI-Disclosure": "generated-by-ai",
      "X-Cutly-Output-Width": String(ai.width),
      "X-Cutly-Output-Height": String(ai.height),
      ...rateHeaders,
      ...budgetHeaders,
      ...securityHeaders(),
      ...ai.headers,
    });

    return finish(new Response(ai.bytes.slice().buffer as ArrayBuffer, { status: 200, headers }), {
      style: parsed.style,
      aspectRatio: parsed.aspectRatio,
      outputWidth: ai.width,
      outputHeight: ai.height,
      provider: ai.provider,
      model: ai.model,
      costUsd: ai.costUsd,
      budgetRemainingUsd: budget.remainingUsd,
      rateLimitRemaining: rate.remaining,
      rateLimitReset: rate.reset,
    });
  } catch (cause) {
    return finish(problemResponse("INTERNAL_ERROR", { requestId, instance }), {
      errorName: cause instanceof Error ? cause.name : "unknown",
    });
  }
}
