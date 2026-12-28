import type { ErrorCode } from "@/lib/bff/problem";
import type { ProcessError, ProcessErrorCode } from "@/lib/state/machine";

/** Copy accionable de un error de procesamiento, sin culpar al usuario. */
export interface ProcessErrorCopy {
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
  readonly technical: string;
}

/** Resultado normalizado de un fallo del BFF para decidir copy y recuperación. */
export type ProcessFailure =
  { readonly kind: "rate_limited" } | { readonly kind: "error"; readonly code: ProcessErrorCode };

const errorCopy: Record<ProcessErrorCode, ProcessErrorCopy> = {
  processing_failed: {
    title: "Hubo un problema temporal.",
    body: "Tu archivo sigue en memoria y no tienes que volver a subirlo.",
    actionLabel: "Reintentar",
    technical: "Error temporal del servicio.",
  },
  timeout: {
    title: "El recorte tardó demasiado.",
    body: "Tu archivo sigue en memoria y puedes reintentar sin volver a subirlo.",
    actionLabel: "Reintentar",
    technical: "Tiempo de espera agotado.",
  },
  server_error: {
    title: "El servicio no está disponible.",
    body: "Es un fallo temporal del servicio. Tu archivo sigue en memoria y no tienes que volver a subirlo.",
    actionLabel: "Reintentar",
    technical: "Error del servidor.",
  },
  network: {
    title: "No pudimos conectar.",
    body: "Revisa tu conexión e inténtalo de nuevo. Tu archivo sigue en memoria y no tienes que volver a subirlo.",
    actionLabel: "Reintentar",
    technical: "Fallo de red.",
  },
};

export function processErrorCopy(error: ProcessError): ProcessErrorCopy {
  return errorCopy[error.code];
}

export function processFailureFromHttpStatus(status: number): ProcessFailure {
  if (status === 429) {
    return { kind: "rate_limited" };
  }
  if (status === 408 || status === 504) {
    return { kind: "error", code: "timeout" };
  }
  if (status >= 500) {
    return { kind: "error", code: "server_error" };
  }
  return { kind: "error", code: "processing_failed" };
}

const serverErrorCodes: ReadonlySet<ErrorCode> = new Set([
  "MODEL_UNAVAILABLE",
  "RESOURCE_EXHAUSTED",
  "INVALID_OUTPUT",
  "PROVIDER_ERROR",
  "INTERNAL_ERROR",
]);

export function processFailureFromErrorCode(code: ErrorCode): ProcessFailure {
  if (code === "RATE_LIMITED" || code === "BUDGET_EXCEEDED") {
    return { kind: "rate_limited" };
  }
  if (code === "INFERENCE_TIMEOUT") {
    return { kind: "error", code: "timeout" };
  }
  if (serverErrorCodes.has(code)) {
    return { kind: "error", code: "server_error" };
  }
  return { kind: "error", code: "processing_failed" };
}
