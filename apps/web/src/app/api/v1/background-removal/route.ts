/**
 * `POST /api/v1/background-removal` (F07).
 *
 * Orden de defensa: origen → CSRF → sesión → rate limit → tamaño → validación
 * de imagen → cliente de IA. La respuesta PNG se streamea sin bufferizar.
 */

import { removeBackground } from "@/lib/ai/client";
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
import { defaultAppConfig } from "@/lib/config/schema";
import { getAppOrigin, getCsrfSecret, getIpHashSalt, getSessionSecret } from "@/lib/env";
import { validateImageFile } from "@/lib/image/validate";
import type { InvalidReason, InputFormat } from "@/lib/image/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_MULTIPART_OVERHEAD = 64 * 1024;
const MULTIPART_BODY_LIMIT = defaultAppConfig.limits.maxUploadBytes + MAX_MULTIPART_OVERHEAD;
const ALLOWED_FIELDS = new Set(["image", "refine", "maxEdge"]);
const REFINE_VALUES = new Set(["auto", "on", "off"]);

interface ParsedUpload {
  readonly ok: true;
  readonly bytes: Uint8Array;
  readonly format: InputFormat;
  readonly width: number;
  readonly height: number;
  readonly refine: "auto" | "on" | "off";
  readonly maxEdge: number;
}

interface UploadRejection {
  readonly ok: false;
  readonly code: ErrorCode;
  readonly detail: string;
  readonly extra?: Record<string, unknown>;
}

type UploadResult = ParsedUpload | UploadRejection;

function appendCookies(response: Response, cookies: readonly string[]): void {
  for (const cookie of cookies) {
    response.headers.append("Set-Cookie", cookie);
  }
}

function multipartBoundary(contentType: string): string | null {
  const match = /^multipart\/form-data\s*;\s*boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);

  return match?.[1] ?? match?.[2]?.trim() ?? null;
}

function rejectionFor(reason: InvalidReason): UploadRejection {
  switch (reason) {
    case "size":
      return {
        ok: false,
        code: "FILE_TOO_LARGE",
        detail: "El límite de subida es 4 MiB. Normaliza la imagen a 2048 px antes de enviarla.",
        extra: { maxBytes: defaultAppConfig.limits.maxUploadBytes },
      };
    case "format":
    case "svg":
    case "heic":
    case "animated":
      return { ok: false, code: "UNSUPPORTED_MEDIA_TYPE", detail: "Usa JPEG, PNG o WebP." };
    case "damaged":
      return {
        ok: false,
        code: "IMAGE_DECODE_FAILED",
        detail: "El archivo está dañado o no es una imagen válida.",
      };
    case "dimensions":
    case "pixels":
      return {
        ok: false,
        code: "IMAGE_DIMENSIONS",
        detail: "La imagen debe medir entre 64×64 y 20 MP, con un lado mayor de 2048 px.",
      };
  }
}

async function parseUpload(form: FormData): Promise<UploadResult> {
  for (const key of form.keys()) {
    if (!ALLOWED_FIELDS.has(key)) {
      return {
        ok: false,
        code: "INVALID_REQUEST",
        detail: "La petición contiene campos no permitidos.",
      };
    }
  }

  const images = form.getAll("image");
  if (images.length !== 1) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      detail: 'Falta el campo obligatorio "image" o hay más de uno.',
    };
  }

  const image = images[0];
  if (!image || typeof image === "string") {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      detail: 'El campo "image" debe ser un archivo.',
    };
  }

  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes.byteLength > defaultAppConfig.limits.maxUploadBytes) {
    return rejectionFor("size");
  }

  const validation = validateImageFile(
    {
      name: "image",
      type: image.type,
      size: bytes.byteLength,
      bytes,
    },
    {
      ...defaultAppConfig.limits,
      maxSourceBytes: defaultAppConfig.limits.maxUploadBytes,
    },
  );

  if (!validation.ok) {
    return rejectionFor(validation.reason);
  }
  if (Math.max(validation.width, validation.height) > defaultAppConfig.limits.inferenceMaxEdge) {
    return rejectionFor("dimensions");
  }

  const refineValue = form.get("refine");
  if (
    refineValue !== null &&
    (typeof refineValue !== "string" || !REFINE_VALUES.has(refineValue))
  ) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      detail: '"refine" debe ser auto, on u off.',
    };
  }

  const maxEdgeValue = form.get("maxEdge");
  let maxEdge: number = defaultAppConfig.limits.inferenceMaxEdge;
  if (maxEdgeValue !== null) {
    if (typeof maxEdgeValue !== "string" || !/^\d{1,4}$/.test(maxEdgeValue)) {
      return {
        ok: false,
        code: "INVALID_REQUEST",
        detail: '"maxEdge" debe ser un entero entre 512 y 2048.',
      };
    }
    maxEdge = Number(maxEdgeValue);
    if (maxEdge < 512 || maxEdge > defaultAppConfig.limits.inferenceMaxEdge) {
      return {
        ok: false,
        code: "INVALID_REQUEST",
        detail: '"maxEdge" debe ser un entero entre 512 y 2048.',
      };
    }
  }

  return {
    ok: true,
    bytes,
    format: validation.format,
    width: validation.width,
    height: validation.height,
    refine: (refineValue as "auto" | "on" | "off" | null) ?? "auto",
    maxEdge,
  };
}

export async function POST(request: Request): Promise<Response> {
  const requestId = createRequestId();
  const startedAt = performance.now();
  const instance = new URL(request.url).pathname;
  const secureCookies = secureCookiesFor(request.url, request.headers.get("x-forwarded-proto"));
  const newCookies: string[] = [];

  const finish = (response: Response, fields: Record<string, unknown> = {}): Response => {
    appendCookies(response, newCookies);
    logApiEvent("background_removal", {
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
      return finish(
        problemResponse("CSRF_FAILED", {
          requestId,
          instance,
        }),
      );
    }

    const sessionSecret = getSessionSecret();
    const { session, isNew } = resolveSession(request.headers.get("cookie"), sessionSecret);
    if (isNew) {
      newCookies.push(sessionCookie(session, secureCookies));
    }

    const rate = consumeRateLimit({
      session: hashRateLimitKey("session", session.id, sessionSecret),
      ip: hashRateLimitKey("ip", clientIp(request.headers), getIpHashSalt()),
    });
    const rateHeaders = rateLimitHeaders(rate);

    if (!rate.allowed) {
      const retryAfter = rate.retryAfter ?? 60;
      return finish(
        problemResponse("RATE_LIMITED", {
          requestId,
          instance,
          detail: `Has alcanzado el límite. Espera ${retryAfter} segundos.`,
          retryAfter,
          headers: rateHeaders,
        }),
        { rateLimited: true },
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!multipartBoundary(contentType)) {
      return finish(
        problemResponse("INVALID_REQUEST", {
          requestId,
          instance,
          detail: "El cuerpo debe ser multipart/form-data.",
          headers: rateHeaders,
        }),
      );
    }

    const body = await readBoundedBody(request, MULTIPART_BODY_LIMIT);
    if (!body.ok) {
      return finish(
        body.reason === "too-large"
          ? problemResponse("FILE_TOO_LARGE", {
              requestId,
              instance,
              headers: rateHeaders,
              extra: { maxBytes: defaultAppConfig.limits.maxUploadBytes },
            })
          : problemResponse("INVALID_REQUEST", {
              requestId,
              instance,
              detail: "No pudimos leer el cuerpo de la petición.",
              headers: rateHeaders,
            }),
      );
    }

    let form: FormData;
    try {
      form = await new Response(body.bytes.slice().buffer as ArrayBuffer, {
        headers: { "content-type": contentType },
      }).formData();
    } catch {
      return finish(
        problemResponse("INVALID_REQUEST", {
          requestId,
          instance,
          detail: "El multipart está mal formado.",
          headers: rateHeaders,
        }),
      );
    }

    const upload = await parseUpload(form);
    if (!upload.ok) {
      return finish(
        problemResponse(upload.code, {
          requestId,
          instance,
          detail: upload.detail,
          headers: rateHeaders,
          ...(upload.extra === undefined ? {} : { extra: upload.extra }),
        }),
      );
    }

    const ai = await removeBackground(
      {
        bytes: upload.bytes,
        contentType: upload.format,
        maxEdge: upload.maxEdge,
        refine: upload.refine,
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
          headers: rateHeaders,
          ...(ai.retryAfter === undefined ? {} : { retryAfter: ai.retryAfter }),
        }),
      );
    }

    const headers = new Headers({
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "Content-Disposition": 'inline; filename="cutly-cutout.png"',
      "X-Request-Id": requestId,
      "X-Cutly-Input-Width": String(upload.width),
      "X-Cutly-Input-Height": String(upload.height),
      "X-Cutly-Output-Width": String(ai.outputWidth),
      "X-Cutly-Output-Height": String(ai.outputHeight),
      ...rateHeaders,
      ...securityHeaders(),
      ...ai.headers,
    });

    return finish(new Response(ai.stream, { status: 200, headers }), {
      inputWidth: upload.width,
      inputHeight: upload.height,
      outputWidth: ai.outputWidth,
      outputHeight: ai.outputHeight,
    });
  } catch (cause) {
    return finish(problemResponse("INTERNAL_ERROR", { requestId, instance }), {
      errorName: cause instanceof Error ? cause.name : "unknown",
    });
  }
}
