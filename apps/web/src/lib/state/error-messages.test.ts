import { describe, expect, it } from "vitest";
import type { ErrorCode } from "@/lib/bff/problem";
import {
  processErrorCopy,
  processFailureFromErrorCode,
  processFailureFromHttpStatus,
} from "@/lib/state/error-messages";
import type { ProcessErrorCode } from "@/lib/state/machine";

const expected: Record<ProcessErrorCode, { readonly title: string; readonly technical: string }> = {
  processing_failed: {
    title: "Hubo un problema temporal.",
    technical: "Error temporal del servicio.",
  },
  timeout: {
    title: "El recorte tardó demasiado.",
    technical: "Tiempo de espera agotado.",
  },
  server_error: {
    title: "El servicio no está disponible.",
    technical: "Error del servidor.",
  },
  network: {
    title: "No pudimos conectar.",
    technical: "Fallo de red.",
  },
};

describe("processErrorCopy", () => {
  it("maps every error code to actionable, non-blaming copy", () => {
    for (const [code, copy] of Object.entries(expected) as [
      ProcessErrorCode,
      (typeof expected)[ProcessErrorCode],
    ][]) {
      const result = processErrorCopy({ code, requestId: "req_1" });
      expect(result.title).toBe(copy.title);
      expect(result.technical).toBe(copy.technical);
      expect(result.actionLabel).toBe("Reintentar");
      expect(result.body).toMatch(/Tu archivo sigue en memoria/);
      expect(result.body).not.toMatch(/culpa|error tuyo|inválid/i);
    }
  });
});

describe("processFailureFromHttpStatus", () => {
  it("maps 429 to the rate-limit recovery path", () => {
    expect(processFailureFromHttpStatus(429)).toEqual({ kind: "rate_limited" });
  });

  it("maps 408 and 504 to timeouts", () => {
    expect(processFailureFromHttpStatus(408)).toEqual({ kind: "error", code: "timeout" });
    expect(processFailureFromHttpStatus(504)).toEqual({ kind: "error", code: "timeout" });
  });

  it("maps 5xx to server errors", () => {
    for (const status of [500, 502, 503, 599]) {
      expect(processFailureFromHttpStatus(status)).toEqual({
        kind: "error",
        code: "server_error",
      });
    }
  });

  it("falls back to a generic processing failure for other statuses", () => {
    for (const status of [400, 401, 403, 404, 413, 422]) {
      expect(processFailureFromHttpStatus(status)).toEqual({
        kind: "error",
        code: "processing_failed",
      });
    }
  });
});

describe("processFailureFromErrorCode", () => {
  it("maps rate and budget limits to the rate-limit recovery path", () => {
    for (const code of ["RATE_LIMITED", "BUDGET_EXCEEDED"] as const) {
      expect(processFailureFromErrorCode(code)).toEqual({ kind: "rate_limited" });
    }
  });

  it("maps inference timeouts to timeout recovery", () => {
    expect(processFailureFromErrorCode("INFERENCE_TIMEOUT")).toEqual({
      kind: "error",
      code: "timeout",
    });
  });

  it("maps provider and inference failures to server errors", () => {
    const serverCodes: readonly ErrorCode[] = [
      "MODEL_UNAVAILABLE",
      "RESOURCE_EXHAUSTED",
      "INVALID_OUTPUT",
      "PROVIDER_ERROR",
      "INTERNAL_ERROR",
    ];
    for (const code of serverCodes) {
      expect(processFailureFromErrorCode(code)).toEqual({
        kind: "error",
        code: "server_error",
      });
    }
  });

  it("maps validation and request errors to a generic processing failure", () => {
    for (const code of [
      "INVALID_REQUEST",
      "ORIGIN_NOT_ALLOWED",
      "CSRF_FAILED",
      "FILE_TOO_LARGE",
      "UNSUPPORTED_MEDIA_TYPE",
      "IMAGE_DECODE_FAILED",
      "IMAGE_DIMENSIONS",
      "FEATURE_DISABLED",
      "CONSENT_REQUIRED",
      "PROMPT_REJECTED",
    ] as const) {
      expect(processFailureFromErrorCode(code)).toEqual({
        kind: "error",
        code: "processing_failed",
      });
    }
  });
});
