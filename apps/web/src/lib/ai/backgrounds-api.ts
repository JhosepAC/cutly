/**
 * Cliente de navegador para `POST /api/v1/ai-backgrounds` (F11).
 *
 * - Obtiene el token CSRF de la sesión anónima antes de mutar.
 * - Envía el consentimiento explícito y no incluye datos del sujeto.
 * - Devuelve bytes PNG + metadatos de divulgación o un error tipado del
 *   contrato `application/problem+json`.
 * - La cancelación se propaga con `AbortError` para que la UI no muestre un
 *   error de proveedor cuando la persona cancela.
 */

import type { AiBackgroundAspectRatio, AiBackgroundStyle } from "@/lib/ai/backgrounds-policy";
import type { ErrorCode } from "@/lib/bff/problem";

const SESSION_ENDPOINT = "/api/v1/session";
const GENERATE_ENDPOINT = "/api/v1/ai-backgrounds";
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_HEADER_BYTES = 33;
const MAX_OUTPUT_BYTES = 4_194_304;

export interface GenerateAiBackgroundRequest {
  readonly prompt: string;
  readonly style: AiBackgroundStyle;
  readonly aspectRatio: AiBackgroundAspectRatio;
  readonly signal?: AbortSignal;
  readonly fetcher?: typeof fetch;
}

export interface AiBackgroundMetadata {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly provider: string;
  readonly model: string;
  readonly modelVersion: string;
  readonly costUsd: number;
  readonly disclosure: "generated-by-ai";
}

export interface AiBackgroundApiFailure {
  readonly ok: false;
  readonly code: ErrorCode;
  readonly detail: string;
  readonly status: number;
  readonly retryAfter?: number;
  readonly category?: string;
}

export type AiBackgroundApiResult =
  ({ readonly ok: true } & AiBackgroundMetadata) | AiBackgroundApiFailure;

interface SessionPayload {
  readonly csrf?: { readonly token?: unknown };
}

interface ProblemPayload {
  readonly code?: unknown;
  readonly detail?: unknown;
  readonly retryAfter?: unknown;
  readonly category?: unknown;
}

function abortError(): Error {
  if (typeof DOMException === "function") {
    return new DOMException("La generación se canceló.", "AbortError");
  }
  const error = new Error("La generación se canceló.");
  error.name = "AbortError";
  return error;
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return Boolean(signal?.aborted);
}

function failure(
  status: number,
  code: ErrorCode,
  detail: string,
  extra: { readonly retryAfter?: number | undefined; readonly category?: string | undefined } = {},
): AiBackgroundApiFailure {
  return {
    ok: false,
    status,
    code,
    detail,
    ...(extra.retryAfter === undefined ? {} : { retryAfter: extra.retryAfter }),
    ...(extra.category === undefined ? {} : { category: extra.category }),
  };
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

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < PNG_HEADER_BYTES || bytes.length > MAX_OUTPUT_BYTES) {
    return null;
  }
  if (!PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    return null;
  }
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") {
    return null;
  }
  const width = readUint32(bytes, 16);
  const height = readUint32(bytes, 20);
  if (width < 1 || height < 1 || width > 4096 || height > 4096) {
    return null;
  }
  return { width, height };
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
  return Number.isFinite(parsed) && parsed >= 0 ? Math.min(parsed, 1) : 0;
}

function retryAfterFrom(response: Response, body: ProblemPayload): number | undefined {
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

function mapProblem(
  status: number,
  body: ProblemPayload,
  retryAfter: number | undefined,
): AiBackgroundApiFailure {
  const code = typeof body.code === "string" ? (body.code as ErrorCode) : undefined;
  const detail =
    typeof body.detail === "string" && body.detail.trim()
      ? body.detail
      : "No pudimos generar el fondo. Inténtalo de nuevo.";
  const category = typeof body.category === "string" ? body.category : undefined;

  if (status === 429) {
    return failure(
      status,
      code === "BUDGET_EXCEEDED" ? "BUDGET_EXCEEDED" : "RATE_LIMITED",
      detail,
      { retryAfter, ...(category === undefined ? {} : { category }) },
    );
  }
  if (status === 403) {
    return failure(
      status,
      code === "FEATURE_DISABLED" || code === "CONSENT_REQUIRED" ? code : "FEATURE_DISABLED",
      detail,
      { retryAfter },
    );
  }
  if (status === 422) {
    return failure(status, "PROMPT_REJECTED", detail, {
      retryAfter,
      ...(category === undefined ? {} : { category }),
    });
  }
  if (status === 504) {
    return failure(status, "INFERENCE_TIMEOUT", detail, { retryAfter });
  }
  if (status === 503) {
    return failure(status, "MODEL_UNAVAILABLE", detail, { retryAfter });
  }
  if (status === 502) {
    return failure(status, "PROVIDER_ERROR", detail, { retryAfter });
  }
  if (status === 400) {
    return failure(status, "INVALID_REQUEST", detail);
  }
  return failure(status, "PROVIDER_ERROR", detail, { retryAfter });
}

async function readProblem(response: Response): Promise<ProblemPayload> {
  try {
    const payload: unknown = await response.json();
    return payload && typeof payload === "object" ? (payload as ProblemPayload) : {};
  } catch {
    return {};
  }
}

/** Obtiene (o renueva) el token CSRF de la sesión anónima. */
export async function fetchCsrfToken(
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetcher(SESSION_ENDPOINT, {
    method: "GET",
    headers: { accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw new Error(`La sesión respondió ${response.status}.`);
  }
  const payload = (await response.json()) as SessionPayload;
  const token = payload.csrf?.token;
  if (typeof token !== "string" || token.length < 16) {
    throw new Error("La sesión no devolvió un token CSRF válido.");
  }
  return token;
}

/**
 * Genera un fondo IA a través del BFF. Lanza `AbortError` solo si la persona
 * cancela; los fallos de red/servidor se devuelven como resultado tipado.
 */
export async function requestAiBackground(
  request: GenerateAiBackgroundRequest,
): Promise<AiBackgroundApiResult> {
  const fetcher = request.fetcher ?? fetch;
  const signal = request.signal;

  if (isAborted(signal)) {
    throw abortError();
  }

  let csrf: string;
  try {
    csrf = await fetchCsrfToken(fetcher, signal);
  } catch {
    if (isAborted(signal)) {
      throw abortError();
    }
    return failure(
      503,
      "MODEL_UNAVAILABLE",
      "No pudimos iniciar una sesión segura. Recarga la página e inténtalo de nuevo.",
    );
  }

  let response: Response;
  try {
    response = await fetcher(GENERATE_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "image/png, application/problem+json",
        "X-CSRF-Token": csrf,
      },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({
        prompt: request.prompt,
        style: request.style,
        aspectRatio: request.aspectRatio,
        consent: true,
      }),
      ...(signal ? { signal } : {}),
    });
  } catch {
    if (isAborted(signal)) {
      throw abortError();
    }
    return failure(
      503,
      "MODEL_UNAVAILABLE",
      "No pudimos conectar con el generador. Revisa tu conexión e inténtalo de nuevo.",
    );
  }

  if (!response.ok) {
    const body = await readProblem(response);
    return mapProblem(response.status, body, retryAfterFrom(response, body));
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("image/png")) {
    await response.body?.cancel().catch(() => undefined);
    return failure(502, "INVALID_OUTPUT", "El generador no devolvió una imagen válida.");
  }
  if (response.headers.get("x-cutly-ai-disclosure") !== "generated-by-ai") {
    await response.body?.cancel().catch(() => undefined);
    return failure(502, "INVALID_OUTPUT", "Falta la divulgación de contenido generado por IA.");
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    if (isAborted(signal)) {
      throw abortError();
    }
    return failure(502, "INVALID_OUTPUT", "No pudimos leer la imagen generada.");
  }

  const dimensions = pngDimensions(bytes);
  if (!dimensions) {
    return failure(502, "INVALID_OUTPUT", "La imagen generada no es un PNG válido.");
  }

  return {
    ok: true,
    bytes,
    width: dimensions.width,
    height: dimensions.height,
    provider: sanitizeToken(response.headers.get("x-cutly-ai-provider"), "unknown"),
    model: sanitizeToken(response.headers.get("x-cutly-ai-model"), "unknown"),
    modelVersion: sanitizeVersion(response.headers.get("x-cutly-ai-model-version")),
    costUsd: parseCost(response.headers.get("x-cutly-ai-cost-usd")),
    disclosure: "generated-by-ai",
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

/** Crea una URL local para el PNG; cae a `data:` si el entorno no soporta blobs. */
export function aiBackgroundObjectUrl(bytes: Uint8Array): string {
  if (
    typeof Blob === "function" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    return URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" }));
  }
  return `data:image/png;base64,${bytesToBase64(bytes)}`;
}
