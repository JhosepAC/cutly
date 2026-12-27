/**
 * Errores RFC 9457 (`application/problem+json`) del contrato público (F07).
 *
 * `code` es la parte estable que consume la UI; `detail` es texto para la
 * persona. Nunca se incluyen rutas internas, stack traces, nombres de archivo
 * ni contenido de la imagen.
 */

import { securityHeaders } from "@/lib/bff/security-headers";

export type ErrorCode =
  | "INVALID_REQUEST"
  | "ORIGIN_NOT_ALLOWED"
  | "CSRF_FAILED"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "IMAGE_DECODE_FAILED"
  | "IMAGE_DIMENSIONS"
  | "RATE_LIMITED"
  | "FEATURE_DISABLED"
  | "CONSENT_REQUIRED"
  | "PROMPT_REJECTED"
  | "INFERENCE_TIMEOUT"
  | "MODEL_UNAVAILABLE"
  | "RESOURCE_EXHAUSTED"
  | "INVALID_OUTPUT"
  | "PROVIDER_ERROR"
  | "BUDGET_EXCEEDED"
  | "INTERNAL_ERROR";

interface ErrorDefinition {
  readonly status: number;
  readonly title: string;
  readonly slug: string;
  readonly detail: string;
}

export const ERROR_CATALOG: Record<ErrorCode, ErrorDefinition> = {
  INVALID_REQUEST: {
    status: 400,
    title: "Petición inválida",
    slug: "invalid-request",
    detail: "Revisa los campos de la petición e inténtalo de nuevo.",
  },
  ORIGIN_NOT_ALLOWED: {
    status: 403,
    title: "Origen no permitido",
    slug: "origin-not-allowed",
    detail: "La petición no proviene de un origen autorizado.",
  },
  CSRF_FAILED: {
    status: 403,
    title: "Verificación CSRF fallida",
    slug: "csrf-failed",
    detail: "Recarga la página e inténtalo de nuevo.",
  },
  FILE_TOO_LARGE: {
    status: 413,
    title: "El archivo es demasiado grande",
    slug: "file-too-large",
    detail: "El límite de subida es 4 MiB. Normaliza la imagen a 2048 px antes de enviarla.",
  },
  UNSUPPORTED_MEDIA_TYPE: {
    status: 415,
    title: "Formato no soportado",
    slug: "unsupported-media-type",
    detail: "Usa JPEG, PNG o WebP.",
  },
  IMAGE_DECODE_FAILED: {
    status: 422,
    title: "No pudimos leer la imagen",
    slug: "image-decode-failed",
    detail: "El archivo está dañado o no es una imagen válida.",
  },
  IMAGE_DIMENSIONS: {
    status: 422,
    title: "Dimensiones no válidas",
    slug: "image-dimensions",
    detail: "La imagen debe medir entre 64×64 y 20 MP, con un lado mayor de 2048 px.",
  },
  RATE_LIMITED: {
    status: 429,
    title: "Demasiadas peticiones",
    slug: "rate-limited",
    detail: "Has alcanzado el límite. Espera antes de volver a intentarlo.",
  },
  FEATURE_DISABLED: {
    status: 403,
    title: "Función no disponible",
    slug: "feature-disabled",
    detail: "Esta función todavía no está activada.",
  },
  CONSENT_REQUIRED: {
    status: 403,
    title: "Necesitamos tu consentimiento",
    slug: "consent-required",
    detail:
      "Acepta el envío del prompt al servicio de IA y el uso de la imagen generada con divulgación.",
  },
  PROMPT_REJECTED: {
    status: 422,
    title: "El prompt no cumple las normas",
    slug: "prompt-rejected",
    detail: "Cambia la descripción e inténtalo de nuevo.",
  },
  INFERENCE_TIMEOUT: {
    status: 504,
    title: "La operación tardó demasiado",
    slug: "inference-timeout",
    detail: "El procesamiento superó el tiempo máximo. Reintenta.",
  },
  MODEL_UNAVAILABLE: {
    status: 503,
    title: "Servicio de IA no disponible",
    slug: "model-unavailable",
    detail: "El modelo no está listo o el servicio no responde. Reintenta en unos segundos.",
  },
  RESOURCE_EXHAUSTED: {
    status: 503,
    title: "Estamos saturados",
    slug: "resource-exhausted",
    detail: "Hay demasiadas peticiones en curso. Reintenta en unos segundos.",
  },
  INVALID_OUTPUT: {
    status: 502,
    title: "No pudimos generar un resultado válido",
    slug: "invalid-output",
    detail: "Reintenta con otra imagen o en unos segundos.",
  },
  PROVIDER_ERROR: {
    status: 502,
    title: "El servicio de IA falló",
    slug: "provider-error",
    detail: "Reintenta en unos segundos.",
  },
  BUDGET_EXCEEDED: {
    status: 429,
    title: "Límite de uso alcanzado",
    slug: "budget-exceeded",
    detail: "Se ha agotado el presupuesto disponible para esta función.",
  },
  INTERNAL_ERROR: {
    status: 500,
    title: "Error interno",
    slug: "internal-error",
    detail: "Algo salió mal. Usa el identificador para reportarlo.",
  },
};

export interface ProblemBody {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance?: string;
  readonly code: ErrorCode;
  readonly requestId: string;
  readonly retryAfter?: number;
  readonly [key: string]: unknown;
}

export interface ProblemOptions {
  readonly requestId: string;
  readonly detail?: string;
  readonly instance?: string;
  readonly retryAfter?: number;
  readonly headers?: Record<string, string>;
  readonly cookies?: readonly string[];
  readonly extra?: Record<string, unknown>;
}

export function problemBody(code: ErrorCode, options: ProblemOptions): ProblemBody {
  const definition = ERROR_CATALOG[code];

  return {
    ...(options.extra ?? {}),
    type: `https://cutly.app/errors/${definition.slug}`,
    title: definition.title,
    status: definition.status,
    detail: options.detail ?? definition.detail,
    ...(options.instance === undefined ? {} : { instance: options.instance }),
    code,
    requestId: options.requestId,
    ...(options.retryAfter === undefined ? {} : { retryAfter: options.retryAfter }),
  };
}

export function problemResponse(code: ErrorCode, options: ProblemOptions): Response {
  const definition = ERROR_CATALOG[code];
  const headers = new Headers({
    "Content-Type": "application/problem+json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Request-Id": options.requestId,
    ...securityHeaders(),
    ...(options.headers ?? {}),
  });

  if (options.retryAfter !== undefined) {
    headers.set("Retry-After", String(options.retryAfter));
  }
  for (const cookie of options.cookies ?? []) {
    headers.append("Set-Cookie", cookie);
  }

  return new Response(JSON.stringify(problemBody(code, options)), {
    status: definition.status,
    headers,
  });
}
