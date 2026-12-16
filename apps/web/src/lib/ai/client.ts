/**
 * Cliente HTTP del BFF hacia el servicio de IA (F07).
 *
 * - Autenticación interna con `Authorization: Bearer`.
 * - Timeout total de 70 s (60 s por intento) y cancelación si el navegador
 *   cierra la conexión.
 * - Reintento acotado solo para 5xx idempotentes/errores de red, nunca para 4xx.
 * - La respuesta PNG se valida en los primeros bytes y se streamea sin
 *   bufferizar el cuerpo completo.
 */

import { parseEnv } from "@/lib/env";
import type { InputFormat } from "@/lib/image/types";
import type { ErrorCode } from "@/lib/bff/problem";

const DEFAULT_TOTAL_TIMEOUT_MS = 70_000;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 150;
const PNG_HEADER_BYTES = 33;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export interface RemoveBackgroundInput {
  readonly bytes: Uint8Array;
  readonly contentType: InputFormat;
  readonly maxEdge: number;
  readonly refine: "auto" | "on" | "off";
  readonly requestId: string;
  readonly signal?: AbortSignal;
}

export interface AiSuccess {
  readonly ok: true;
  readonly stream: ReadableStream<Uint8Array>;
  readonly headers: Record<string, string>;
  readonly outputWidth: number;
  readonly outputHeight: number;
}

export interface AiFailure {
  readonly ok: false;
  readonly status: number;
  readonly code: ErrorCode;
  readonly detail: string;
  readonly retryAfter?: number;
}

export type AiResult = AiSuccess | AiFailure;

export interface AiClientOptions {
  readonly url?: string | undefined;
  readonly token?: string | undefined;
  readonly timeoutMs?: number;
  readonly attemptTimeoutMs?: number;
  readonly fetcher?: typeof fetch;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly now?: () => number;
}

function failure(status: number, code: ErrorCode, detail: string, retryAfter?: number): AiFailure {
  return {
    ok: false,
    status,
    code,
    detail,
    ...(retryAfter === undefined ? {} : { retryAfter }),
  };
}

function timeoutFailure(): AiFailure {
  return failure(
    504,
    "INFERENCE_TIMEOUT",
    "El procesamiento superó el tiempo máximo. Reintenta.",
    5,
  );
}

function unavailableFailure(): AiFailure {
  return failure(
    503,
    "MODEL_UNAVAILABLE",
    "El servicio de IA no responde. Reintenta en unos segundos.",
    10,
  );
}

function buildForm(input: RemoveBackgroundInput): FormData {
  const form = new FormData();
  const copy = input.bytes.slice();

  form.append(
    "image",
    new Blob([copy.buffer as ArrayBuffer], { type: input.contentType }),
    "image",
  );
  form.append("max_edge", String(input.maxEdge));
  form.append("refine", input.refine);

  return form;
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

function hasPngSignature(bytes: Uint8Array): boolean {
  return PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array<ArrayBuffer> {
  const merged = new Uint8Array(left.length + right.length);
  merged.set(left, 0);
  merged.set(right, left.length);
  return merged;
}

interface PeekedPng {
  readonly stream: ReadableStream<Uint8Array>;
  readonly width: number;
  readonly height: number;
}

/**
 * Lee solo lo necesario para comprobar la firma e IHDR del PNG. El resto del
 * cuerpo se encadena al stream de salida sin acumularlo.
 */
async function peekPng(body: ReadableStream<Uint8Array>): Promise<PeekedPng | null> {
  const reader = body.getReader();
  let head = new Uint8Array(0);

  try {
    while (head.length < PNG_HEADER_BYTES) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        head = concat(head, value);
      }
    }
  } catch (cause) {
    await reader.cancel().catch(() => undefined);
    throw cause;
  }

  if (head.length < PNG_HEADER_BYTES || !hasPngSignature(head)) {
    await reader.cancel().catch(() => undefined);
    return null;
  }

  const chunkType = String.fromCharCode(...head.subarray(12, 16));
  const width = readUint32(head, 16);
  const height = readUint32(head, 20);
  if (chunkType !== "IHDR" || width < 1 || height < 1 || width > 4096 || height > 4096) {
    await reader.cancel().catch(() => undefined);
    return null;
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(head);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      if (value) {
        controller.enqueue(value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });

  return { stream, width, height };
}

const NUMERIC_HEADERS = [
  ["x-cutly-inference-ms", "X-Cutly-Inference-Ms", /^\d{1,7}$/],
  ["x-cutly-input-width", "X-Cutly-Input-Width", /^\d{1,5}$/],
  ["x-cutly-input-height", "X-Cutly-Input-Height", /^\d{1,5}$/],
] as const;

function copyAiHeaders(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  const model = headers.get("x-cutly-model");
  const modelVersion = headers.get("x-cutly-model-version");
  const refined = headers.get("x-cutly-refined");

  if (model && /^[A-Za-z0-9._-]{1,64}$/.test(model)) {
    result["X-Cutly-Model"] = model;
  }
  if (modelVersion && /^[a-f0-9]{8,64}$/i.test(modelVersion)) {
    result["X-Cutly-Model-Version"] = modelVersion;
  }
  if (refined === "true" || refined === "false") {
    result["X-Cutly-Refined"] = refined;
  }
  for (const [internal, external, pattern] of NUMERIC_HEADERS) {
    const value = headers.get(internal);
    if (value && pattern.test(value)) {
      result[external] = value;
    }
  }

  return result;
}

function mapStatus(status: number, aiCode: string | undefined): AiFailure {
  switch (status) {
    case 413:
      return failure(413, "FILE_TOO_LARGE", "La imagen supera el límite del servicio de IA.");
    case 415:
      return failure(415, "UNSUPPORTED_MEDIA_TYPE", "Usa JPEG, PNG o WebP.");
    case 422:
      if (aiCode === "IMAGE_DIMENSIONS") {
        return failure(
          422,
          "IMAGE_DIMENSIONS",
          "La imagen debe medir entre 64×64 y 20 MP, con un lado mayor de 2048 px.",
        );
      }
      if (aiCode === "INVALID_OUTPUT") {
        return failure(502, "INVALID_OUTPUT", "El servicio de IA no devolvió una máscara válida.");
      }
      return failure(
        422,
        "IMAGE_DECODE_FAILED",
        "El archivo está dañado o no es una imagen válida.",
      );
    case 503:
      return aiCode === "RESOURCE_EXHAUSTED"
        ? failure(503, "RESOURCE_EXHAUSTED", "Hay demasiadas peticiones en curso.", 5)
        : failure(503, "MODEL_UNAVAILABLE", "El modelo todavía no está disponible.", 10);
    case 504:
      return failure(504, "INFERENCE_TIMEOUT", "La inferencia superó el tiempo máximo.", 5);
    default:
      return failure(502, "PROVIDER_ERROR", "El servicio de IA devolvió un error.");
  }
}

interface AiProblemBody {
  readonly code?: unknown;
  readonly retryAfter?: unknown;
}

async function readAiProblem(response: Response): Promise<AiProblemBody> {
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === "object") {
      return payload as AiProblemBody;
    }
  } catch {
    // El cuerpo no era JSON; se mapea por status.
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

function isRetryableStatus(status: number): boolean {
  return status === 500 || status === 502;
}

export async function removeBackground(
  input: RemoveBackgroundInput,
  options: AiClientOptions = {},
): Promise<AiResult> {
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
  const endpoint = new URL("/v1/remove-background", url);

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
          "X-Request-Id": input.requestId,
        },
        body: buildForm(input),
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
      const body = await readAiProblem(response).catch((): AiProblemBody => ({}));
      const mapped = mapStatus(
        response.status,
        typeof body.code === "string" ? body.code : undefined,
      );
      const retryAfter = retryAfterFrom(response, body);

      if (isRetryableStatus(response.status) && attempt < MAX_ATTEMPTS && now() < deadline) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }

      return retryAfter === undefined ? mapped : { ...mapped, retryAfter };
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.startsWith("image/png") || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      return failure(502, "INVALID_OUTPUT", "El servicio de IA no devolvió un PNG válido.");
    }

    let peeked: PeekedPng | null;
    try {
      peeked = await peekPng(response.body);
    } catch {
      return overallSignal.aborted
        ? timeoutFailure()
        : failure(502, "INVALID_OUTPUT", "El servicio de IA no devolvió un PNG válido.");
    }

    if (!peeked) {
      return failure(502, "INVALID_OUTPUT", "El servicio de IA no devolvió un PNG válido.");
    }

    return {
      ok: true,
      stream: peeked.stream,
      headers: copyAiHeaders(response.headers),
      outputWidth: peeked.width,
      outputHeight: peeked.height,
    };
  }

  return unavailableFailure();
}
