import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultTransform, type Background } from "@/lib/composition/model";
import type { LayerImage } from "@/lib/composition/renderer";
import { runCompositionExport } from "@/lib/export/engine";
import { createAbortError, ExportError } from "@/lib/export/errors";
import { resolveExportDimensions } from "@/lib/export/options";

interface FakeContext {
  fillStyle: string | unknown;
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: string;
  save: ReturnType<typeof vi.fn>;
  restore: ReturnType<typeof vi.fn>;
  clearRect: ReturnType<typeof vi.fn>;
  fillRect: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
  translate: ReturnType<typeof vi.fn>;
  rotate: ReturnType<typeof vi.fn>;
  scale: ReturnType<typeof vi.fn>;
  createLinearGradient: ReturnType<typeof vi.fn>;
  fills: { color: string; rect: number[] }[];
}

function fakeContext(): FakeContext {
  const fills: { color: string; rect: number[] }[] = [];
  const ctx: FakeContext = {
    fillStyle: "",
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn((x: number, y: number, width: number, height: number) => {
      fills.push({ color: String(ctx.fillStyle), rect: [x, y, width, height] });
    }),
    drawImage: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fills,
  };
  return ctx;
}

function blobWith(type: string, size = 32): Blob {
  return new Blob([new Uint8Array(size)], { type });
}

function defaultMime(type: string | undefined): string {
  if (!type) {
    return "image/png";
  }
  return type === "image/jpg" ? "image/jpeg" : type;
}

interface OffscreenRecord {
  readonly width: number;
  readonly height: number;
  readonly ctx: FakeContext;
  readonly calls: { type?: string; quality?: number }[];
}

interface OffscreenOptions {
  readonly encode?: (
    options: { type?: string; quality?: number },
    surface: { width: number; height: number },
    call: number,
  ) => Blob | Promise<Blob>;
  readonly construct?: (width: number, height: number, call: number) => void;
  readonly getContext?: (record: OffscreenRecord) => unknown;
}

function installOffscreen(options: OffscreenOptions = {}) {
  const records: OffscreenRecord[] = [];
  let encodeCalls = 0;
  let constructCalls = 0;
  class FakeOffscreenCanvas {
    readonly width: number;
    readonly height: number;
    readonly ctx = fakeContext();
    readonly calls: { type?: string; quality?: number }[] = [];

    constructor(width: number, height: number) {
      constructCalls += 1;
      options.construct?.(width, height, constructCalls);
      this.width = width;
      this.height = height;
      records.push(this as unknown as OffscreenRecord);
    }

    getContext(): unknown {
      if (options.getContext) {
        return options.getContext(this as unknown as OffscreenRecord);
      }
      return this.ctx;
    }

    convertToBlob(blobOptions: { type?: string; quality?: number } = {}): Promise<Blob> {
      this.calls.push(blobOptions);
      encodeCalls += 1;
      if (options.encode) {
        return Promise.resolve(options.encode(blobOptions, this, encodeCalls));
      }
      return Promise.resolve(blobWith(defaultMime(blobOptions.type)));
    }
  }
  vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
  return { records };
}

function request(overrides: Partial<Parameters<typeof runCompositionExport>[0]> = {}) {
  return {
    image: { width: 2048, height: 2560 },
    background: { kind: "transparent" } as Background,
    transform: defaultTransform(),
    format: "png" as const,
    size: "original" as const,
    ...overrides,
  };
}

async function expectExportError(promise: Promise<unknown>, code: string): Promise<ExportError> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ExportError);
  expect((caught as ExportError).code).toBe(code);
  return caught as ExportError;
}

describe("runCompositionExport", () => {
  let domGetContext: ReturnType<typeof vi.spyOn>;
  let domToBlob: ReturnType<typeof vi.spyOn>;
  let domContexts: FakeContext[];

  beforeEach(() => {
    domContexts = [];
    domGetContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockImplementation(function (this: HTMLCanvasElement) {
        let ctx = domContexts.find(
          (candidate) => candidate === (this as unknown as { __ctx?: FakeContext }).__ctx,
        );
        if (!ctx) {
          ctx = fakeContext();
          (this as unknown as { __ctx?: FakeContext }).__ctx = ctx;
          domContexts.push(ctx);
        }
        return ctx as unknown as CanvasRenderingContext2D;
      } as unknown as typeof HTMLCanvasElement.prototype.getContext);
    domToBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
      callback: BlobCallback,
      type?: string,
    ) {
      callback(blobWith(defaultMime(type)));
    });
  });

  afterEach(() => {
    domGetContext.mockRestore();
    domToBlob.mockRestore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("exports PNG via OffscreenCanvas with real progress and validation", async () => {
    const { records } = installOffscreen();
    const progress: number[] = [];
    const now = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));
    const result = await runCompositionExport(
      request({ onProgress: (value) => progress.push(value), now, random: () => 0 }),
    );

    expect(result).toMatchObject({
      format: "png",
      mime: "image/png",
      width: 2048,
      height: 2560,
      requestedWidth: 2048,
      requestedHeight: 2560,
      reduced: false,
      quality: null,
      bytes: 32,
      filename: "cutly-20260102-030405-0.png",
    });
    expect(result.blob.type).toBe("image/png");
    expect(progress).toEqual([10, 55, 90, 100]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ width: 2048, height: 2560 });
    expect(records[0]?.calls).toEqual([{ type: "image/png" }]);
    // PNG transparente: se limpia pero no se pinta ningún fondo.
    expect(records[0]?.ctx.clearRect).toHaveBeenCalledWith(0, 0, 2048, 2560);
    expect(records[0]?.ctx.fills).toEqual([]);
    expect(domGetContext).not.toHaveBeenCalled();
  });

  it("applies a white matte only for JPG and passes quality to lossy encoders", async () => {
    const { records } = installOffscreen();
    const jpg = await runCompositionExport(
      request({
        image: { width: 400, height: 500 },
        format: "jpg",
        quality: 80,
      }),
    );
    expect(jpg).toMatchObject({
      format: "jpg",
      mime: "image/jpeg",
      width: 400,
      height: 500,
      quality: 80,
      filename: expect.stringMatching(/^cutly-\d{8}-\d{6}-[a-z0-9]+\.jpg$/),
    });
    expect(records[0]?.calls).toEqual([{ type: "image/jpeg", quality: 0.8 }]);
    expect(records[0]?.ctx.fills).toEqual([{ color: "#ffffff", rect: [0, 0, 400, 500] }]);

    const webp = await runCompositionExport(
      request({ image: { width: 400, height: 500 }, format: "webp", quality: 75 }),
    );
    expect(webp).toMatchObject({
      format: "webp",
      mime: "image/webp",
      quality: 75,
      filename: expect.stringMatching(/\.webp$/),
    });
    expect(records[1]?.calls).toEqual([{ type: "image/webp", quality: 0.75 }]);
    // WebP conserva alpha: sin matte.
    expect(records[1]?.ctx.fills).toEqual([]);
  });

  it("paints the matte under an opaque background for JPG", async () => {
    const { records } = installOffscreen();
    await runCompositionExport(
      request({
        image: { width: 400, height: 500 },
        background: { kind: "color", value: "#c6f24e" },
        format: "jpg",
      }),
    );
    expect(records[0]?.ctx.fills).toEqual([
      { color: "#ffffff", rect: [0, 0, 400, 500] },
      { color: "#c6f24e", rect: [0, 0, 400, 500] },
    ]);
  });

  it("accepts image/jpg as a JPEG MIME type", async () => {
    installOffscreen({ encode: () => blobWith("image/jpg") });
    const result = await runCompositionExport(request({ format: "jpg" }));
    expect(result.blob.type).toBe("image/jpg");
    expect(result.format).toBe("jpg");
  });

  it("passes subject geometry to the renderer", async () => {
    const { records } = installOffscreen();
    const subject: LayerImage = {
      source: { tag: "subject" } as unknown as CanvasImageSource,
      width: 512,
      height: 512,
    };
    await runCompositionExport(
      request({
        image: { width: 2048, height: 2560 },
        background: { kind: "color", value: "#112233" },
        subject,
      }),
    );
    expect(records[0]?.ctx.drawImage).toHaveBeenCalledWith(
      subject.source,
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("falls back to a DOM canvas when OffscreenCanvas is unavailable", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    const result = await runCompositionExport(request({ image: { width: 400, height: 500 } }));
    expect(result).toMatchObject({ width: 400, height: 500, format: "png" });
    expect(domGetContext).toHaveBeenCalled();
    expect(domToBlob).toHaveBeenCalledTimes(1);
    const args = domToBlob.mock.calls[0];
    expect(args[1]).toBe("image/png");
    expect(args[2]).toBeUndefined();
    expect(args.length).toBe(2);
  });

  it("sends the normalized quality to DOM toBlob for JPEG", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    await runCompositionExport(
      request({ image: { width: 400, height: 500 }, format: "jpg", quality: 70 }),
    );
    const args = domToBlob.mock.calls[0];
    expect(args[1]).toBe("image/jpeg");
    expect(args[2]).toBe(0.7);
    expect(domContexts[0]?.fills).toEqual([{ color: "#ffffff", rect: [0, 0, 400, 500] }]);
  });

  it("uses the DOM canvas when OffscreenCanvas has no 2D context", async () => {
    const { records } = installOffscreen({ getContext: () => null });
    const result = await runCompositionExport(request({ image: { width: 400, height: 500 } }));
    expect(result.width).toBe(400);
    expect(records[0]?.calls).toEqual([]);
    expect(domToBlob).toHaveBeenCalledTimes(1);
  });

  it("falls back to the DOM canvas when OffscreenCanvas construction fails generically", async () => {
    installOffscreen({
      construct: () => {
        throw new Error("no soportado");
      },
    });
    const result = await runCompositionExport(request({ image: { width: 400, height: 500 } }));
    expect(result.width).toBe(400);
    expect(domToBlob).toHaveBeenCalledTimes(1);
  });

  it("reduces automatically when the canvas constructor rejects a large size (Safari/iOS)", async () => {
    const progress: number[] = [];
    const { records } = installOffscreen({
      construct: (_width, height) => {
        if (height > 2000) {
          throw new RangeError("canvas too large");
        }
      },
    });
    const result = await runCompositionExport(
      request({ onProgress: (value) => progress.push(value) }),
    );
    expect(result).toMatchObject({
      requestedWidth: 2048,
      requestedHeight: 2560,
      width: 1536,
      height: 1920,
      reduced: true,
    });
    expect(records).toHaveLength(1);
    expect(progress).toEqual([10, 55, 90, 100]);
  });

  it("reduces automatically when encoding hits a quota error", async () => {
    const { records } = installOffscreen({
      encode: (_options, _surface, call) => {
        if (call === 1) {
          throw new DOMException("quota", "QuotaExceededError");
        }
        return blobWith("image/png");
      },
    });
    const result = await runCompositionExport(request());
    expect(result).toMatchObject({
      width: 1536,
      height: 1920,
      requestedWidth: 2048,
      requestedHeight: 2560,
      reduced: true,
    });
    expect(records).toHaveLength(2);
    expect(records.map((record) => [record.width, record.height])).toEqual([
      [2048, 2560],
      [1536, 1920],
    ]);
  });

  it("reduces automatically for a failed DOM encode and retries smaller sizes", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    let call = 0;
    domToBlob.mockImplementation(function (callback: BlobCallback, type?: string) {
      call += 1;
      if (call === 1) {
        callback(null);
        return;
      }
      callback(blobWith(defaultMime(type)));
    });
    const result = await runCompositionExport(request({ image: { width: 400, height: 500 } }));
    expect(result).toMatchObject({ width: 300, height: 375, reduced: true });
    expect(domToBlob).toHaveBeenCalledTimes(2);
  });

  it("does not retry tainted canvas errors", async () => {
    const { records } = installOffscreen({
      encode: () => {
        throw new DOMException("tainted", "SecurityError");
      },
    });
    await expectExportError(runCompositionExport(request()), "tainted_canvas");
    expect(records).toHaveLength(1);
  });

  it("classifies SecurityError while preparing the context as tainted", async () => {
    const { records } = installOffscreen({
      getContext: () => {
        throw new DOMException("tainted", "SecurityError");
      },
    });
    await expectExportError(runCompositionExport(request()), "tainted_canvas");
    expect(records).toHaveLength(1);
    expect(domGetContext).not.toHaveBeenCalled();
  });

  it("does not retry WebP when the encoder returns a different MIME type", async () => {
    const { records } = installOffscreen({ encode: () => blobWith("image/png") });
    const error = await expectExportError(
      runCompositionExport(request({ format: "webp" })),
      "unsupported_format",
    );
    expect(error.message).toContain("WebP");
    expect(records).toHaveLength(1);
  });

  it("exhausts retries for empty blobs and rejects with encode_failed", async () => {
    const { records } = installOffscreen({ encode: () => blobWith("image/png", 0) });
    await expectExportError(runCompositionExport(request()), "encode_failed");
    expect(records).toHaveLength(4);
    expect(records.map((record) => [record.width, record.height])).toEqual([
      [2048, 2560],
      [1536, 1920],
      [1024, 1280],
      [716, 896],
    ]);
  });

  it("retries when the encoder returns the wrong type for PNG", async () => {
    const { records } = installOffscreen({ encode: () => blobWith("image/jpeg") });
    const error = await expectExportError(runCompositionExport(request()), "encode_failed");
    expect(error.message).toContain("formato esperado");
    expect(records).toHaveLength(4);
  });

  it("accepts blobs without a type and validates them separately", async () => {
    installOffscreen({ encode: () => new Blob([new Uint8Array([1, 2, 3])]) });
    const result = await runCompositionExport(request());
    expect(result.bytes).toBe(3);
    expect(result.blob.type).toBe("");
  });

  it("classifies generic render failures as encode_failed and retries", async () => {
    installOffscreen({
      getContext: () => {
        const ctx = fakeContext();
        ctx.fillRect = vi.fn(() => {
          throw new Error("boom");
        });
        return ctx;
      },
    });
    await expectExportError(
      runCompositionExport(
        request({
          background: { kind: "color", value: "#112233" },
          image: { width: 40, height: 50 },
        }),
      ),
      "encode_failed",
    );
  });

  it("rejects with canvas_unavailable when no canvas exists", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    vi.stubGlobal("document", undefined);
    await expectExportError(runCompositionExport(request()), "canvas_unavailable");
  });

  it("uses a safe fallback when the composition input is invalid", async () => {
    const { records } = installOffscreen();
    const result = await runCompositionExport(
      request({
        image: { width: Number.NaN, height: -10 },
        background: { kind: "color", value: "#112233" },
        subject: { source: {} as CanvasImageSource, width: 10, height: 10 },
      }),
    );
    expect(result.requestedWidth).toBeGreaterThanOrEqual(1);
    expect(result.requestedHeight).toBeGreaterThanOrEqual(1);
    expect(records).toHaveLength(1);
  });

  it("rejects immediately with AbortError when the signal is already aborted", async () => {
    const { records } = installOffscreen();
    const controller = new AbortController();
    controller.abort();
    const progress: number[] = [];
    let caught: unknown;
    try {
      await runCompositionExport(
        request({ signal: controller.signal, onProgress: (value) => progress.push(value) }),
      );
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe("AbortError");
    expect(records).toHaveLength(0);
    expect(progress).toEqual([]);
  });

  it("aborts while encoding and ignores late encoder results", async () => {
    let resolveEncode: ((blob: Blob) => void) | undefined;
    const { records } = installOffscreen({
      encode: () =>
        new Promise<Blob>((resolve) => {
          resolveEncode = resolve;
        }),
    });
    const controller = new AbortController();
    const progress: number[] = [];
    const promise = runCompositionExport(
      request({ signal: controller.signal, onProgress: (value) => progress.push(value) }),
    );
    await vi.waitFor(() => expect(records).toHaveLength(1));
    expect(records[0]?.calls).toHaveLength(1);
    controller.abort();
    let caught: unknown;
    try {
      await promise;
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe("AbortError");
    expect(progress).toEqual([10, 55]);
    resolveEncode?.(blobWith("image/png"));
    await Promise.resolve();
    await Promise.resolve();
    expect(progress).toEqual([10, 55]);
  });

  it("aborts during a retry loop without starting the next attempt", async () => {
    const controller = new AbortController();
    const { records } = installOffscreen({
      construct: () => {
        controller.abort();
        throw new RangeError("too large");
      },
    });
    let caught: unknown;
    try {
      await runCompositionExport(request({ signal: controller.signal }));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe("AbortError");
    expect(records).toHaveLength(0);
  });

  it("keeps progress monotonic and clamps invalid quality", async () => {
    const { records } = installOffscreen();
    const progress: number[] = [];
    const result = await runCompositionExport(
      request({
        format: "jpg",
        quality: Number.NaN,
        onProgress: (value) => {
          progress.push(value);
        },
      }),
    );
    expect(progress).toEqual([10, 55, 90, 100]);
    expect(result.quality).toBe(90);
    expect(records[0]?.calls).toEqual([{ type: "image/jpeg", quality: 0.9 }]);
  });

  it("uses a custom maxEdge for the requested dimensions", async () => {
    installOffscreen();
    const result = await runCompositionExport(
      request({ image: { width: 2048, height: 2560 }, maxEdge: 1000 }),
    );
    const expected = resolveExportDimensions({ width: 2048, height: 2560 }, "original", 1000);
    expect(result.requestedWidth).toBe(expected.width);
    expect(result.requestedHeight).toBe(expected.height);
    expect(result.width).toBe(expected.width);
  });

  it("refina el sujeto en export >2048, reporta progreso 35 y libera la capa refinada", async () => {
    vi.stubGlobal("Worker", undefined);
    vi.stubGlobal(
      "ImageData",
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number,
        ) {}
      },
    );
    const { records } = installOffscreen();
    const progress: number[] = [];
    const refinedCanvases: HTMLCanvasElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName) as HTMLElement;
      if (tagName === "canvas") {
        refinedCanvases.push(element as HTMLCanvasElement);
      }
      return element;
    }) as typeof document.createElement);

    const subjectCanvas = document.createElement("canvas");
    subjectCanvas.width = 64;
    subjectCanvas.height = 64;
    refinedCanvases.length = 0;

    let width = 0;
    let height = 0;
    type RefineContext = ReturnType<typeof fakeContext> & {
      getImageData: ReturnType<typeof vi.fn>;
      putImageData: ReturnType<typeof vi.fn>;
    };
    const refineRef: { ctx: RefineContext | null } = { ctx: null };
    domGetContext.mockImplementation(function (this: HTMLCanvasElement) {
      if (this === subjectCanvas) {
        return fakeContext() as unknown as CanvasRenderingContext2D;
      }
      width = this.width;
      height = this.height;
      const ctx: RefineContext = {
        ...fakeContext(),
        getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let index = 0; index < w * h; index += 1) {
            const offset = index * 4;
            const luminance = index % w < w / 2 ? 220 : 40;
            data[offset] = luminance;
            data[offset + 1] = luminance;
            data[offset + 2] = luminance;
            data[offset + 3] = index % w < w / 2 ? 255 : 0;
          }
          return { data, width: w, height: h };
        }),
        putImageData: vi.fn(),
      };
      refineRef.ctx = ctx;
      return ctx as unknown as CanvasRenderingContext2D;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext);

    const subject: LayerImage = {
      source: subjectCanvas,
      width: 64,
      height: 64,
    };
    const result = await runCompositionExport(
      request({
        image: { width: 2048, height: 2560 },
        subject,
        transform: { ...defaultTransform(), scale: 0.25 },
        releaseSurface: true,
        onProgress: (value) => progress.push(value),
      }),
    );

    expect(result).toMatchObject({ width: 2048, height: 2560 });
    expect(progress).toEqual([10, 35, 55, 90, 100]);
    expect(domGetContext).toHaveBeenCalled();
    expect(width).toBe(461);
    expect(height).toBe(576);
    const refineCtx = refineRef.ctx as RefineContext | null;
    expect(refineCtx?.getImageData).toHaveBeenCalledWith(0, 0, 461, 576);
    expect(refineCtx?.putImageData).toHaveBeenCalledTimes(1);
    const refinedCanvas = refinedCanvases[0];
    expect(refinedCanvas).toBeDefined();
    expect(refinedCanvas?.width).toBe(0);
    expect(refinedCanvas?.height).toBe(0);
    expect(subjectCanvas.width).toBe(64);
    expect(subjectCanvas.height).toBe(64);
    expect(records[0]?.ctx.drawImage).toHaveBeenCalledWith(
      refinedCanvas,
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("libera la superficie DOM tras exportar y también tras reintentos", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    const created: HTMLCanvasElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName) as HTMLElement;
      if (tagName === "canvas") {
        created.push(element as HTMLCanvasElement);
      }
      return element;
    }) as typeof document.createElement);
    let call = 0;
    domToBlob.mockImplementation(function (callback: BlobCallback, type?: string) {
      call += 1;
      if (call === 1) {
        callback(null);
        return;
      }
      callback(blobWith(defaultMime(type)));
    });

    const result = await runCompositionExport(
      request({ image: { width: 400, height: 500 }, releaseSurface: true }),
    );
    expect(result).toMatchObject({ width: 300, height: 375, reduced: true });
    expect(created).toHaveLength(2);
    for (const canvas of created) {
      expect(canvas.width).toBe(0);
      expect(canvas.height).toBe(0);
    }
  });

  it("mantiene la superficie DOM accesible cuando releaseSurface no está activo", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    const created: HTMLCanvasElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName) as HTMLElement;
      if (tagName === "canvas") {
        created.push(element as HTMLCanvasElement);
      }
      return element;
    }) as typeof document.createElement);
    await runCompositionExport(request({ image: { width: 400, height: 500 } }));
    expect(created[0]?.width).toBe(400);
    expect(created[0]?.height).toBe(500);
  });

  it("supports abort errors created without DOMException", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    vi.stubGlobal("document", undefined);
    const signal = {
      aborted: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as AbortSignal;
    let caught: unknown;
    try {
      await runCompositionExport(request({ signal }));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe("AbortError");
    expect(createAbortError().name).toBe("AbortError");
  });
});
