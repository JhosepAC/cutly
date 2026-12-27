import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAbortError,
  describeExportError,
  ExportError,
  isAbortError,
  isExportError,
  type ExportErrorCode,
} from "@/lib/export/errors";

describe("ExportError", () => {
  it("keeps the code, name and optional cause", () => {
    const cause = new RangeError("too big");
    const error = new ExportError("canvas_limit", "límite", cause);
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ExportError);
    expect(error.name).toBe("ExportError");
    expect(error.code).toBe("canvas_limit");
    expect(error.message).toBe("límite");
    expect(error.cause).toBe(cause);
    expect(isExportError(error)).toBe(true);
    expect(isExportError(new Error("x"))).toBe(false);
    expect(isExportError(null)).toBe(false);

    const plain = new ExportError("encode_failed", "sin causa");
    expect("cause" in plain).toBe(false);
  });

  it("creates and detects abort errors even without DOMException", () => {
    const abort = createAbortError();
    expect(isAbortError(abort)).toBe(true);
    expect(isAbortError(new Error("x"))).toBe(false);
    expect(isAbortError(null)).toBe(false);
    expect(isAbortError({ name: "AbortError" })).toBe(true);
  });

  it("falls back to a plain Error if DOMException cannot be constructed", () => {
    const original = globalThis.DOMException;
    class BrokenDOMException {
      constructor() {
        throw new TypeError("no DOMException");
      }
    }
    vi.stubGlobal("DOMException", BrokenDOMException);
    try {
      const error = createAbortError();
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe("AbortError");
      expect(isAbortError(error)).toBe(true);
    } finally {
      vi.stubGlobal("DOMException", original);
    }
  });
});

describe("describeExportError", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const cases: readonly {
    readonly code: ExportErrorCode;
    readonly title: string;
    readonly canRetry: boolean;
    readonly canReduce: boolean;
  }[] = [
    {
      code: "canvas_unavailable",
      title: "No se pudo preparar el lienzo",
      canRetry: true,
      canReduce: false,
    },
    {
      code: "tainted_canvas",
      title: "El navegador bloqueó la composición",
      canRetry: false,
      canReduce: false,
    },
    {
      code: "canvas_limit",
      title: "La imagen supera el límite del navegador",
      canRetry: true,
      canReduce: true,
    },
    {
      code: "encode_failed",
      title: "No se pudo generar el archivo",
      canRetry: true,
      canReduce: true,
    },
    {
      code: "unsupported_format",
      title: "Formato no disponible",
      canRetry: false,
      canReduce: false,
    },
    {
      code: "download_failed",
      title: "No se pudo iniciar la descarga",
      canRetry: true,
      canReduce: false,
    },
  ];

  it.each(cases)(
    "translates $code into actionable copy",
    ({ code, title, canRetry, canReduce }) => {
      const copy = describeExportError(new ExportError(code, "detalle"));
      expect(copy).toEqual({
        title,
        body: expect.stringMatching(/\S/),
        canRetry,
        canReduce,
      });
    },
  );

  it("describes aborts and unknown errors", () => {
    const abort = describeExportError(createAbortError());
    expect(abort).toMatchObject({
      title: "Exportación cancelada",
      canRetry: true,
      canReduce: false,
    });

    const unknown = describeExportError(new Error("raro"));
    expect(unknown).toMatchObject({
      title: "No se pudo exportar la imagen",
      canRetry: true,
      canReduce: false,
    });
  });
});
