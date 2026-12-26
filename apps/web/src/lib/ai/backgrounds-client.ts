/**
 * Cliente HTTP del BFF hacia `POST /v1/ai-backgrounds` del servicio de IA (F11).
 *
 * - Token interno Bearer, timeout total 20 s (15 s por intento).
 * - Reintento acotado solo para 5xx/red; nunca para 4xx.
 * - Valida el PNG, las cabeceras de divulgación y el tamaño máximo de salida.
 * - No registra el prompt ni el contenido de la imagen.
 */

import type { ErrorCode } from "@/lib/bff/problem";
import { parseEnv } from "@/lib/env";
import type { AiBackgroundAspectRatio, AiBackgroundStyle } from "@/lib/ai/backgrounds-policy";

const DEFAULT_TOTAL_TIMEOUT_MS = 20_000;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 150;
const MAX_OUTPUT_BYTES = 4_194_304;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_HEADER_BYTES = 33;

export interface GenerateAiBackgroundInput {
  readonly prompt: string;
  readonly style: AiBackgroundStyle;
  readonly aspectRatio: AiBackgroundAspectRatio;
  readonly requestId: string;
  readonly signal?: AbortSignal;
}

export interface AiBackgroundSuccess {
  readonly ok: true;
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly origin: "generated";
  readonly provider: string;
  readonly model: string;
  readonly modelVersion: string;
  readonly costUsd: number;
  readonly headers: Record<string, string>;
}

export interface AiBackgroundFailure {
  readonly ok: false;
  readonly status: number;
  readonly code: ErrorCode;
  readonly detail: string;
  readonly retryAfter?: number;
  readonly category?: string;
}

export type AiBackgroundResult = AiBackgroundSuccess | AiBackgroundFailure;

export interface AiBackgroundClientOptions {
  readonly url?: string | undefined;
  readonly token?: string | undefined;
  readonly timeoutMs?: number;
  readonly attemptTimeoutMs?: number;
  readonly fetcher?: typeof fetch;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly now?: () => number;
}

function failure(
  status: number,
  code: ErrorCode,
  detail: string,
  retryAfter?: number,
  category?: string,
): AiBackgroundFailure {
  return {
    ok: false,
    status,
    code,
    detail,
    ...(retryAfter === undefined ? {} : { retryAfter }),
    ...(category === undefined ? {} : { category }),
  };
}

function timeoutFailure(): AiBackgroundFailure {
  return failure(504, "INFERENCE_TIMEOUT", "La generación superó el tiempo máximo. Reintenta.", 5);
}

function unavailableFailure(): AiBackgroundFailure {
  return failure(
    503,
    "MODEL_UNAVAILABLE",
    "El servicio de IA no responde. Reintenta en unos segundos.",
    10,
  );
}

function invalidOutput(): AiBackgroundFailure {
  return failure(502, "INVALID_OUTPUT", "El servicio de IA no devolvió una imagen válida.");
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function validPng(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < PNG_HEADER_BYTES || bytes.length > MAX_OUTPUT_BYTES) {
    return null;
  }
  if (!PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    return null;
  }
  const chunkType = String.fromCharCode(...bytes.subarray(12, 16));
  if (chunkType !== "IHDR") {
    return null;
  }
  const width = readUint32(bytes, 16);
  const height = readUint32(bytes, 20);
  if (width < 1 || height < 1 || width > 4096 || height > 4096) {
    return null;
  }
  return { width, height };
}

interface AiProblemBody {
  readonly code?: unknown;
  readonly retryAfter?: unknown;
  readonly category?: unknown;
}

async function readAiProblem(response: Response): Promise<AiProblemBody> {
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === "object") {
      return payload as AiProblemBody;
    }
  } catch {
    // Sin JSON; se mapea por status.
  }
  return {};
}

function retryAfterFrom(response: Response, body: AiProblemBody): number | undefined {
  const header = Number(response.headers.get("retry-after"));
  if (Number.isInteger(header) && header > 0) {
    return header;
  }
  if (
    typeof body.retryAfter === "number" &&
    Number.isInteger(body.retryAfter) &&
    body.retryAfter > 0
  ) {
    return body.retryAfter;
  }
  return undefined;
}

function mapStatus(status: number, body: AiProblemBody): AiBackgroundFailure {
  const code = typeof body.code === "string" ? body.code : undefined;
  const category = typeof body.category === "string" ? body.category : undefined;
  switch (status) {
    case 400:
      return failure(400, "INVALID_REQUEST", "La petición de fondo IA no es válida.");
    case 403:
      if (code === "FEATURE_DISABLED") {
        return failure(403, "FEATURE_DISABLED", "La generación de fondos IA está desactivada.");
      }
      return failure(502, "PROVIDER_ERROR", "El servicio de IA rechazó la petición.");
    case 422:
      if (code === "PROMPT_REJECTED") {
        return failure(
          422,
          "PROMPT_REJECTED",
          "El prompt no cumple la política de contenido.",
          undefined,
          category,
        );
      }
      return failure(502, "PROVIDER_ERROR", "El servicio de IA devolvió un error.");
    case 503:
      return code === "RESOURCE_EXHAUSTED"
        ? failure(503, "RESOURCE_EXHAUSTED", "El servicio de IA está saturado.", 5)
        : failure(503, "MODEL_UNAVAILABLE", "El generador no está disponible.", 10);
    case 504:
      return failure(504, "INFERENCE_TIMEOUT", "La generación superó el tiempo máximo.", 5);
    default:
      return failure(502, "PROVIDER_ERROR", "El servicio de IA devolvió un error.");
  }
}

function sanitizeToken(value: string | null, fallback: string): string {
  return value && /^[A-Za-z0-9._-]{1,64}$/.test(value) ? value : fallback;
}

function sanitizeVersion(value: string | null): string {
  return value && /^[a-f0-9]{8,64}$/i.test(value) ? value : "00000000";
}

function parseCost(value: string | null): number {
  if (value === null) {
    return 0;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return Math.min(parsed, 1);
}

function isRetryableStatus(status: number): boolean {
  return status === 500 || status === 502;
}

export async function generateAiBackground(
  input: GenerateAiBackgroundInput,
  options: AiBackgroundClientOptions = {},
): Promise<AiBackgroundResult> {
  const parsed = parseEnv();
  const url = options.url ?? parsed.AI_SERVICE_URL;
  const token = options.token ?? parsed.AI_SERVICE_TOKEN;

  if (!url || !token) {
    return failure(503, "MODEL_UNAVAILABLE", "El servicio de IA no está configurado.", 10);
  }

  const totalTimeoutMs = options.timeoutMs ?? DEFAULT_TOTAL_TIMEOUT_MS;
  const attemptTimeoutMs = options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
  const fetcher = options.fetcher ?? fetch;
  const sleep =
    options.sleep ??
    ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const now = options.now ?? Date.now;
  const deadline = now() + totalTimeoutMs;
  const overallSignals: AbortSignal[] = [AbortSignal.timeout(totalTimeoutMs)];
  if (input.signal) {
    overallSignals.push(input.signal);
  }
  const overallSignal = AbortSignal.any(overallSignals);
  const endpoint = new URL("/v1/ai-backgrounds", url);
  const body = JSON.stringify({
    prompt: input.prompt,
    style: input.style,
    aspectRatio: input.aspectRatio,
  });

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const remaining = deadline - now();
    if (remaining <= 0 || overallSignal.aborted) {
      return timeoutFailure();
    }

    const attemptSignal = AbortSignal.any([
      overallSignal,
      AbortSignal.timeout(Math.min(attemptTimeoutMs, remaining)),
    ]);

    let response: Response;
    try {
      response = await fetcher(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-Request-Id": input.requestId,
        },
        body,
        cache: "no-store",
        signal: attemptSignal,
      });
    } catch {
      if (overallSignal.aborted) {
        return timeoutFailure();
      }
      if (attempt < MAX_ATTEMPTS) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      return unavailableFailure();
    }

    if (!response.ok) {
      const problem = await readAiProblem(response).catch((): AiProblemBody => ({}));
      const retryAfter = retryAfterFrom(response, problem);
      const mapped = mapStatus(response.status, problem);
      if (isRetryableStatus(response.status) && attempt < MAX_ATTEMPTS && now() < deadline) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      return retryAfter === undefined ? mapped : { ...mapped, retryAfter };
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.startsWith("image/png")) {
      await response.body?.cancel().catch(() => undefined);
      return invalidOutput();
    }
    if (response.headers.get("x-cutly-ai-moderated") !== "true") {
      await response.body?.cancel().catch(() => undefined);
      return invalidOutput();
    }

    let bytes: Uint8Array;
    try {
      const buffer = await response.arrayBuffer();
      bytes = new Uint8Array(buffer);
    } catch {
      return overallSignal.aborted ? timeoutFailure() : invalidOutput();
    }

    const dimensions = validPng(bytes);
    if (!dimensions) {
      return invalidOutput();
    }

    const provider = sanitizeToken(response.headers.get("x-cutly-ai-provider"), "unknown");
    const model = sanitizeToken(response.headers.get("x-cutly-ai-model"), "unknown");
    const modelVersion = sanitizeVersion(response.headers.get("x-cutly-ai-model-version"));
    const originValue = response.headers.get("x-cutly-ai-origin");
    const costUsd = parseCost(response.headers.get("x-cutly-ai-cost-usd"));
    if (originValue !== null && originValue !== "generated") {
      return invalidOutput();
    }

    const headers: Record<string, string> = {
      "X-Cutly-AI-Origin": "generated",
      "X-Cutly-AI-Provider": provider,
      "X-Cutly-AI-Model": model,
      "X-Cutly-AI-Model-Version": modelVersion,
      "X-Cutly-AI-Cost-Usd": costUsd.toFixed(4),
      "X-Cutly-AI-Moderated": "true",
    };

    return {
      ok: true,
      bytes,
      width: dimensions.width,
      height: dimensions.height,
      origin: "generated",
      provider,
      model,
      modelVersion,
      costUsd,
      headers,
    };
  }

  return unavailableFailure();
}
