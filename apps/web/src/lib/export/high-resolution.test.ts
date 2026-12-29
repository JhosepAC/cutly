import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultTransform, type Transform } from "@/lib/composition/model";
import type { LayerImage } from "@/lib/composition/renderer";
import type { CompositionGeometry } from "@/lib/composition/transform";
import { createAbortError } from "@/lib/export/errors";
import {
  HIGH_RESOLUTION_REFINE_EDGE,
  refineImageData,
  refineSubjectForExport,
  shouldRefineHighResolution,
} from "@/lib/export/high-resolution";
import { refineRgbaGuided } from "@/lib/export/refinement";

class FakeImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, height?: number) {
    if (typeof dataOrWidth === "number") {
      this.width = dataOrWidth;
      this.height = widthOrHeight;
      this.data = new Uint8ClampedArray(this.width * this.height * 4);
      return;
    }
    this.data = dataOrWidth;
    this.width = widthOrHeight;
    this.height = height ?? 1;
  }
}

interface WorkerMessage {
  readonly id: number;
  readonly buffer: ArrayBuffer;
  readonly width: number;
  readonly height: number;
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  static mode: "succeed" | "echo" | "fail" | "throw" | "silent" = "succeed";

  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;
  readonly messages: {
    readonly message: WorkerMessage;
    readonly transfer: Transferable[];
  }[] = [];

  constructor(
    readonly url: URL,
    readonly options?: WorkerOptions,
  ) {
    if (FakeWorker.mode === "throw") {
      throw new Error("worker no disponible");
    }
    FakeWorker.instances.push(this);
  }

  postMessage(message: WorkerMessage, transfer: Transferable[]): void {
    this.messages.push({ message, transfer });
    if (FakeWorker.mode === "fail") {
      this.onerror?.(new ErrorEvent("error", { message: "fallo worker" }));
      return;
    }
    if (FakeWorker.mode === "echo") {
      this.onmessage?.({
        data: { id: message.id, buffer: message.buffer },
      } as MessageEvent);
      return;
    }
    if (FakeWorker.mode !== "succeed") {
      return;
    }
    const data = new Uint8ClampedArray(message.buffer);
    refineRgbaGuided({ data, width: message.width, height: message.height });
    this.onmessage?.({
      data: { id: message.id, buffer: data.buffer },
    } as MessageEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

function sampleData(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const luminance = x < width / 2 ? 220 : 40;
      const alpha = Math.max(0, Math.min(1, x < width / 2 ? (x + 8) / 24 : (width - x + 8) / 24));
      data[offset] = luminance;
      data[offset + 1] = luminance;
      data[offset + 2] = luminance;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  return data;
}

function canvasLayer(
  width: number,
  height: number,
): {
  readonly layer: LayerImage;
  readonly canvas: HTMLCanvasElement;
} {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { layer: { source: canvas, width, height }, canvas };
}

interface CanvasHarnessOptions {
  readonly context?: "ok" | "null" | "throw";
  readonly failDraw?: boolean;
  readonly failFirstReads?: number;
  readonly failReadAt?: readonly number[];
  readonly failPut?: boolean;
  readonly data?: (width: number, height: number) => Uint8ClampedArray;
}

function installCanvasHarness(options: CanvasHarnessOptions = {}) {
  const contexts = new WeakMap<HTMLCanvasElement, Record<string, unknown>>();
  const created: HTMLCanvasElement[] = [];
  const calls = {
    drawImage: [] as unknown[][],
    getImageData: 0,
    putImageData: [] as unknown[][],
  };
  const originalCreateElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
    const element = originalCreateElement(tagName) as HTMLElement;
    if (tagName === "canvas") {
      created.push(element as HTMLCanvasElement);
    }
    return element;
  }) as typeof document.createElement);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    if (options.context === "throw") {
      throw new Error("sin contexto");
    }
    if (options.context === "null") {
      return null;
    }
    let ctx = contexts.get(this);
    if (!ctx) {
      const createdCtx = {
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
        drawImage: vi.fn((...args: unknown[]) => {
          calls.drawImage.push(args);
          if (options.failDraw) {
            throw new Error("drawImage falló");
          }
        }),
        getImageData: vi.fn((_x: number, _y: number, width: number, height: number) => {
          calls.getImageData += 1;
          if (
            calls.getImageData <= (options.failFirstReads ?? 0) ||
            options.failReadAt?.includes(calls.getImageData)
          ) {
            throw new Error("lectura falló");
          }
          const data = (options.data ?? sampleData)(width, height);
          return new FakeImageData(data, width, height);
        }),
        putImageData: vi.fn((...args: unknown[]) => {
          calls.putImageData.push(args);
          if (options.failPut) {
            throw new Error("escritura falló");
          }
        }),
      };
      contexts.set(this, createdCtx);
      ctx = createdCtx;
    }
    return ctx as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  return { created, calls };
}

const GEOMETRY: CompositionGeometry = {
  canvas: { width: 2048, height: 2049 },
  subject: { width: 2048, height: 2048 },
};
const SMALL_TRANSFORM: Transform = { ...defaultTransform(), scale: 0.25 };

describe("shouldRefineHighResolution", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("solo activa por encima de 2048 px con un sujeto dibujable", () => {
    const { layer } = canvasLayer(512, 512);
    expect(HIGH_RESOLUTION_REFINE_EDGE).toBe(2048);
    expect(shouldRefineHighResolution(2048, 2048, layer)).toBe(false);
    expect(shouldRefineHighResolution(2048, 2560, layer)).toBe(true);
    expect(shouldRefineHighResolution(3276, 4096, layer)).toBe(true);
    expect(shouldRefineHighResolution(4096, 4096, null)).toBe(false);
    expect(
      shouldRefineHighResolution(4096, 4096, {
        source: { tag: "subject" } as unknown as CanvasImageSource,
        width: 512,
        height: 512,
      }),
    ).toBe(false);
    expect(
      shouldRefineHighResolution(4096, 4096, {
        source: layer.source,
        width: 0,
        height: 512,
      }),
    ).toBe(false);
  });

  it("acepta HTMLImageElement, ImageBitmap y OffscreenCanvas", () => {
    class FakeImageBitmap {
      close = vi.fn();
    }
    class FakeOffscreenCanvas {
      width = 64;
      height = 64;
    }
    vi.stubGlobal("ImageBitmap", FakeImageBitmap);
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);

    const image = new Image();
    expect(
      shouldRefineHighResolution(2049, 2049, {
        source: image,
        width: 64,
        height: 64,
      }),
    ).toBe(true);
    const bitmap = new FakeImageBitmap();
    expect(
      shouldRefineHighResolution(2049, 2049, {
        source: bitmap as unknown as CanvasImageSource,
        width: 64,
        height: 64,
      }),
    ).toBe(true);
    const offscreen = new FakeOffscreenCanvas();
    expect(
      shouldRefineHighResolution(2049, 2049, {
        source: offscreen as unknown as CanvasImageSource,
        width: 64,
        height: 64,
      }),
    ).toBe(true);
  });
});

describe("refineImageData", () => {
  afterEach(() => {
    FakeWorker.instances = [];
    FakeWorker.mode = "succeed";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("usa el Worker y transfiere el buffer cuando está disponible", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const width = 32;
    const height = 16;
    const input = sampleData(width, height);
    const expected = refineRgbaGuided({
      data: new Uint8ClampedArray(input),
      width,
      height,
    });
    const output = await refineImageData(
      new FakeImageData(input, width, height) as unknown as ImageData,
      width,
      height,
    );

    expect(output).not.toBeNull();
    expect(Array.from(output ?? [])).toEqual(Array.from(expected));
    expect(FakeWorker.instances).toHaveLength(1);
    const worker = FakeWorker.instances[0];
    expect(worker?.messages).toHaveLength(1);
    expect(worker?.messages[0]?.transfer).toEqual([input.buffer]);
    expect(worker?.terminated).toBe(true);
    expect(worker?.url.pathname).toContain("refinement.worker");
    expect(worker?.options).toEqual({ type: "module" });
  });

  it("recurre al hilo principal si no hay Worker, falla al crearlo o no puede postear", async () => {
    const width = 24;
    const height = 12;
    const makeInput = () => sampleData(width, height);
    const expected = refineRgbaGuided({ data: makeInput(), width, height });

    vi.stubGlobal("Worker", undefined);
    const noWorker = await refineImageData(
      new FakeImageData(makeInput(), width, height) as unknown as ImageData,
      width,
      height,
    );
    expect(Array.from(noWorker ?? [])).toEqual(Array.from(expected));

    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.mode = "throw";
    const constructorFailed = await refineImageData(
      new FakeImageData(makeInput(), width, height) as unknown as ImageData,
      width,
      height,
    );
    expect(Array.from(constructorFailed ?? [])).toEqual(Array.from(expected));

    FakeWorker.mode = "succeed";
    vi.spyOn(FakeWorker.prototype, "postMessage").mockImplementation(() => {
      throw new Error("postMessage falló");
    });
    await expect(
      refineImageData(
        new FakeImageData(makeInput(), width, height) as unknown as ImageData,
        width,
        height,
      ),
    ).rejects.toThrow("postMessage falló");
    expect(FakeWorker.instances.at(-1)?.terminated).toBe(true);
  });

  it("propaga errores del Worker y respeta AbortSignal", async () => {
    const width = 16;
    const height = 16;
    const input = sampleData(width, height);
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.mode = "fail";
    await expect(
      refineImageData(
        new FakeImageData(new Uint8ClampedArray(input), width, height) as unknown as ImageData,
        width,
        height,
      ),
    ).rejects.toThrow("refinement_worker_failed");
    expect(FakeWorker.instances.at(-1)?.terminated).toBe(true);

    const controller = new AbortController();
    controller.abort();
    await expect(
      refineImageData(
        new FakeImageData(new Uint8ClampedArray(input), width, height) as unknown as ImageData,
        width,
        height,
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(FakeWorker.instances).toHaveLength(1);

    FakeWorker.mode = "silent";
    const pendingController = new AbortController();
    const pending = refineImageData(
      new FakeImageData(new Uint8ClampedArray(input), width, height) as unknown as ImageData,
      width,
      height,
      pendingController.signal,
    );
    expect(FakeWorker.instances.at(-1)?.messages).toHaveLength(1);
    pendingController.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(FakeWorker.instances.at(-1)?.terminated).toBe(true);
  });
});

describe("refineSubjectForExport", () => {
  afterEach(() => {
    FakeWorker.instances = [];
    FakeWorker.mode = "succeed";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("escala, refina en worker y devuelve una capa canvas con la colocación exacta", async () => {
    vi.stubGlobal("ImageData", FakeImageData);
    vi.stubGlobal("Worker", FakeWorker);
    const { layer } = canvasLayer(128, 128);
    const harness = installCanvasHarness();

    const refined = await refineSubjectForExport(layer, {
      width: GEOMETRY.canvas.width,
      height: GEOMETRY.canvas.height,
      geometry: GEOMETRY,
      transform: SMALL_TRANSFORM,
    });

    expect(refined).not.toBeNull();
    expect(refined?.width).toBe(461);
    expect(refined?.height).toBe(461);
    expect(refined?.source).toBe(harness.created[0]);
    expect(harness.calls.drawImage[0]).toEqual([layer.source, 0, 0, 461, 461]);
    expect(harness.calls.getImageData).toBe(1);
    expect(harness.calls.putImageData).toHaveLength(1);
    const expected = refineRgbaGuided({
      data: sampleData(461, 461),
      width: 461,
      height: 461,
    });
    const placed = harness.calls.putImageData[0]?.[0] as FakeImageData;
    expect(Array.from(placed.data)).toEqual(Array.from(expected));
    expect(FakeWorker.instances.at(-1)?.terminated).toBe(true);
  });

  it("limita el tamaño de colocación a 4096 px y 16 MP", async () => {
    vi.stubGlobal("ImageData", FakeImageData);
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.mode = "echo";
    const harness = installCanvasHarness({
      data: () => new Uint8ClampedArray(0),
    });
    const { layer } = canvasLayer(512, 512);
    const refined = await refineSubjectForExport(layer, {
      width: 4096,
      height: 4096,
      geometry: {
        canvas: { width: 4096, height: 4096 },
        subject: { width: 512, height: 512 },
      },
      transform: { ...defaultTransform(), scale: 3 },
    });

    expect(refined).not.toBeNull();
    const width = refined?.width ?? 0;
    const height = refined?.height ?? 0;
    expect(Math.max(width, height)).toBeLessThanOrEqual(4096);
    expect(width * height).toBeLessThanOrEqual(16_000_000);
    expect(width).toBeGreaterThan(3000);
    expect(harness.calls.getImageData).toBe(1);
  });

  it("omite el refinado si no hay sujeto dibujable o no hay DOM", async () => {
    const harness = installCanvasHarness();
    const nonDrawable: LayerImage = {
      source: { tag: "subject" } as unknown as CanvasImageSource,
      width: 512,
      height: 512,
    };
    await expect(
      refineSubjectForExport(nonDrawable, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
    expect(harness.created).toHaveLength(0);

    const { layer } = canvasLayer(64, 64);
    vi.stubGlobal("document", undefined);
    await expect(
      refineSubjectForExport(layer, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
  });

  it("libera el canvas y devuelve null cuando el contexto, drawImage o la lectura fallan", async () => {
    vi.stubGlobal("ImageData", FakeImageData);
    const { layer } = canvasLayer(64, 64);

    const noContext = installCanvasHarness({ context: "null" });
    await expect(
      refineSubjectForExport(layer, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
    expect(noContext.created[0]?.width).toBe(0);
    expect(noContext.created[0]?.height).toBe(0);
    vi.restoreAllMocks();

    const throwingContext = installCanvasHarness({ context: "throw" });
    await expect(
      refineSubjectForExport(layer, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
    expect(throwingContext.created[0]?.width).toBe(0);
    vi.restoreAllMocks();

    const badDraw = installCanvasHarness({ failDraw: true });
    await expect(
      refineSubjectForExport(layer, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
    expect(badDraw.created[0]?.width).toBe(0);
    vi.restoreAllMocks();

    const badRead = installCanvasHarness({ failFirstReads: 1, context: "ok" });
    await expect(
      refineSubjectForExport(layer, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
    expect(badRead.created[0]?.width).toBe(0);
  });

  it("reintenta en el hilo principal si el worker falla y libera si falla la escritura", async () => {
    vi.stubGlobal("ImageData", FakeImageData);
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.mode = "fail";
    const harness = installCanvasHarness();
    const { layer } = canvasLayer(64, 64);

    const refined = await refineSubjectForExport(layer, {
      width: GEOMETRY.canvas.width,
      height: GEOMETRY.canvas.height,
      geometry: GEOMETRY,
      transform: SMALL_TRANSFORM,
    });
    expect(refined).not.toBeNull();
    expect(harness.calls.getImageData).toBe(2);
    expect(harness.calls.putImageData).toHaveLength(1);
    vi.restoreAllMocks();

    const badPut = installCanvasHarness({ failPut: true });
    await expect(
      refineSubjectForExport(layer, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
    expect(badPut.created[0]?.width).toBe(0);
    expect(badPut.created[0]?.height).toBe(0);
    vi.restoreAllMocks();

    const secondReadFails = installCanvasHarness({ failReadAt: [2] });
    await expect(
      refineSubjectForExport(layer, {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      }),
    ).resolves.toBeNull();
    expect(secondReadFails.calls.getImageData).toBe(2);
    expect(secondReadFails.created[0]?.width).toBe(0);
  });

  it("aborta antes de crear el canvas o durante el worker", async () => {
    vi.stubGlobal("ImageData", FakeImageData);
    const preAborted = new AbortController();
    preAborted.abort();
    const { layer } = canvasLayer(64, 64);
    const harness = installCanvasHarness();
    await expect(
      refineSubjectForExport(
        layer,
        {
          width: GEOMETRY.canvas.width,
          height: GEOMETRY.canvas.height,
          geometry: GEOMETRY,
          transform: SMALL_TRANSFORM,
        },
        preAborted.signal,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(harness.created).toHaveLength(0);
    vi.restoreAllMocks();

    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.mode = "silent";
    const pendingHarness = installCanvasHarness();
    const controller = new AbortController();
    // El canvas del sujeto ya existe; solo se creará el del refinado al arrancar.
    const promise = refineSubjectForExport(
      layer,
      {
        width: GEOMETRY.canvas.width,
        height: GEOMETRY.canvas.height,
        geometry: GEOMETRY,
        transform: SMALL_TRANSFORM,
      },
      controller.signal,
    );
    expect(FakeWorker.instances.at(-1)?.messages).toHaveLength(1);
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(pendingHarness.created[0]?.width).toBe(0);
    expect(pendingHarness.created[0]?.height).toBe(0);
    expect(FakeWorker.instances.at(-1)?.terminated).toBe(true);
    expect(createAbortError().name).toBe("AbortError");
  });
});
