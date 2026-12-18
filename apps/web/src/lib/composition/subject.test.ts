import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSimulatedCutout, loadLayerImage } from "@/lib/composition/subject";

class FakeImage {
  naturalWidth = 0;
  naturalHeight = 0;
  width = 0;
  height = 0;
  decoding = "";
  crossOrigin: string | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private source = "";

  constructor(
    private readonly behavior: {
      readonly fail?: boolean;
      readonly width?: number;
      readonly height?: number;
    } = {},
  ) {}

  set src(value: string) {
    this.source = value;
    if (this.behavior.fail) {
      this.onerror?.();
      return;
    }
    if (this.behavior.width !== undefined || this.behavior.height !== undefined) {
      this.naturalWidth = this.behavior.width ?? 0;
      this.naturalHeight = this.behavior.height ?? 0;
    } else {
      this.naturalWidth = 640;
      this.naturalHeight = 480;
    }
    this.onload?.();
  }

  get src(): string {
    return this.source;
  }
}

describe("loadLayerImage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads an image with dimensions and optional crossOrigin", async () => {
    vi.stubGlobal("Image", FakeImage);
    const layer = await loadLayerImage("https://example.test/fondo.png", { crossOrigin: true });
    expect(layer.width).toBe(640);
    expect(layer.height).toBe(480);
    expect((layer.source as unknown as FakeImage).crossOrigin).toBe("anonymous");
    expect((layer.source as unknown as FakeImage).decoding).toBe("async");

    const sameOrigin = await loadLayerImage("blob:fondo");
    expect((sameOrigin.source as unknown as FakeImage).crossOrigin).toBeNull();
  });

  it("falls back to 1x1 when natural dimensions are unavailable", async () => {
    vi.stubGlobal(
      "Image",
      class extends FakeImage {
        constructor() {
          super({ width: 0, height: 0 });
        }
      },
    );
    const layer = await loadLayerImage("blob:cero");
    expect(layer.width).toBe(1);
    expect(layer.height).toBe(1);
  });

  it("rejects when loading fails or Image is unavailable", async () => {
    vi.stubGlobal(
      "Image",
      class extends FakeImage {
        constructor() {
          super({ fail: true });
        }
      },
    );
    await expect(loadLayerImage("blob:roto")).rejects.toThrow(/No se pudo cargar/);

    vi.stubGlobal("Image", undefined);
    await expect(loadLayerImage("blob:sin-image")).rejects.toThrow(/Image no disponible/);
  });
});

describe("buildSimulatedCutout", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function stubCanvasContext(result: "ok" | "null" | "throw") {
    const gradient = { addColorStop: vi.fn() };
    const ctx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
      globalCompositeOperation: "source-over",
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      createRadialGradient: vi.fn(() => gradient),
      fillStyle: "",
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => {
      if (result === "throw") {
        throw new Error("no ctx");
      }
      return result === "null" ? null : ctx;
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext);
    return { ctx, gradient };
  }

  it("builds an alpha-masked canvas scaled to the max edge", () => {
    const { ctx } = stubCanvasContext("ok");
    const layer = buildSimulatedCutout(
      { width: 2048, height: 4096 } as unknown as HTMLImageElement,
      "key-1",
    );
    expect(layer).not.toBeNull();
    expect(layer?.width).toBe(512);
    expect(layer?.height).toBe(1024);
    expect(layer?.key).toBe("key-1");
    expect(ctx.imageSmoothingQuality).toBe("high");
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 512, 1024);
    expect(ctx.createRadialGradient).toHaveBeenCalled();
    expect(ctx.fill).toHaveBeenCalled();
    expect(ctx.globalCompositeOperation).toBe("source-over");
  });

  it("uses small dimensions as-is and supports canvas sources", () => {
    stubCanvasContext("ok");
    const source = document.createElement("canvas");
    source.width = 300;
    source.height = 200;
    const layer = buildSimulatedCutout(source, "canvas");
    expect(layer?.width).toBe(300);
    expect(layer?.height).toBe(200);
  });

  it("returns null when dimensions or context are unavailable", () => {
    stubCanvasContext("null");
    expect(
      buildSimulatedCutout({ width: 100, height: 100 } as unknown as HTMLImageElement, "k"),
    ).toBeNull();
    stubCanvasContext("throw");
    expect(
      buildSimulatedCutout({ width: 100, height: 100 } as unknown as HTMLImageElement, "k"),
    ).toBeNull();
    stubCanvasContext("ok");
    expect(
      buildSimulatedCutout({ width: 0, height: 0 } as unknown as HTMLImageElement, "k"),
    ).toBeNull();

    vi.stubGlobal("document", undefined);
    expect(
      buildSimulatedCutout({ width: 10, height: 10 } as unknown as HTMLImageElement, "k"),
    ).toBeNull();
  });
});
