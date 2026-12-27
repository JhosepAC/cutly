import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CompositionRenderer,
  drawBackgroundLayer,
  renderComposition,
  type LayerImage,
  type RenderOptions,
} from "@/lib/composition/renderer";
import type { Background } from "@/lib/composition/model";

interface FakeGradient {
  readonly stops: { readonly offset: number; readonly color: string }[];
  addColorStop: (offset: number, color: string) => void;
}

function fakeContext() {
  const gradient = (): FakeGradient => {
    const stops: { offset: number; color: string }[] = [];
    return {
      stops,
      addColorStop: vi.fn((offset: number, color: string) => {
        stops.push({ offset, color });
      }),
    };
  };
  const gradients: FakeGradient[] = [];
  const ctx = {
    fillStyle: "" as string | FakeGradient,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low" as ImageSmoothingQuality,
    globalCompositeOperation: "source-over" as GlobalCompositeOperation,
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    createLinearGradient: vi.fn(() => {
      const created = gradient();
      gradients.push(created);
      return created;
    }),
    gradients,
  };
  return ctx;
}

type FakeContext = ReturnType<typeof fakeContext>;

const image = (width = 400, height = 300): LayerImage => ({
  source: { tag: "img" } as unknown as CanvasImageSource,
  width,
  height,
});

function options(overrides: Partial<RenderOptions> = {}): RenderOptions {
  return {
    width: 800,
    height: 1000,
    background: { kind: "transparent" },
    ...overrides,
  };
}

describe("drawBackgroundLayer", () => {
  it("does nothing for transparent backgrounds", () => {
    const ctx = fakeContext();
    drawBackgroundLayer(ctx as unknown as CanvasRenderingContext2D, 800, 1000, {
      kind: "transparent",
    });
    expect(ctx.fillRect).not.toHaveBeenCalled();
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it("fills solid colors and validates hex values", () => {
    const ctx = fakeContext();
    drawBackgroundLayer(ctx as unknown as CanvasRenderingContext2D, 800, 1000, {
      kind: "color",
      value: "#C6F24E",
    });
    expect(ctx.fillStyle).toBe("#c6f24e");
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);

    const invalid = fakeContext();
    drawBackgroundLayer(invalid as unknown as CanvasRenderingContext2D, 800, 1000, {
      kind: "color",
      value: "nope",
    });
    expect(invalid.fillStyle).toBe("#000000");
  });

  it("draws sorted gradient stops with clamped colors", () => {
    const ctx = fakeContext();
    const background: Background = {
      kind: "gradient",
      stops: [
        { color: "#ffffff", position: 120 },
        { color: "invalid", position: -5 },
      ],
      angle: 135,
    };
    drawBackgroundLayer(ctx as unknown as CanvasRenderingContext2D, 800, 1000, background);
    expect(ctx.createLinearGradient).toHaveBeenCalledTimes(1);
    expect(ctx.gradients[0]?.stops).toEqual([
      { offset: 0, color: "#000000" },
      { offset: 1, color: "#ffffff" },
    ]);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);
  });

  it("draws library and uploaded backgrounds with cover/contain or fallback", () => {
    const ctx = fakeContext();
    drawBackgroundLayer(
      ctx as unknown as CanvasRenderingContext2D,
      800,
      1000,
      { kind: "library", id: "paper", fit: "cover" },
      image(400, 200),
    );
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), -600, 0, 2000, 1000);
    expect(ctx.imageSmoothingQuality).toBe("high");

    const contain = fakeContext();
    drawBackgroundLayer(
      contain as unknown as CanvasRenderingContext2D,
      800,
      1000,
      { kind: "upload", id: "u1", name: "fondo.png", fit: "contain" },
      image(400, 200),
    );
    expect(contain.fillStyle).toBe("#cfd8d3");
    expect(contain.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);
    expect(contain.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 300, 800, 400);

    const missing = fakeContext();
    drawBackgroundLayer(
      missing as unknown as CanvasRenderingContext2D,
      800,
      1000,
      { kind: "upload", id: "u1", name: "fondo.png", fit: "cover" },
      null,
      "#123456",
    );
    expect(missing.fillStyle).toBe("#123456");
    expect(missing.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);
  });

  it("draws a deterministic placeholder for AI backgrounds", () => {
    const ctx = fakeContext();
    drawBackgroundLayer(ctx as unknown as CanvasRenderingContext2D, 800, 1000, {
      kind: "ai",
      prompt: "estudio",
    });
    expect(ctx.gradients[0]?.stops).toEqual([
      { offset: 0, color: "#dbe5d0" },
      { offset: 1, color: "#a3b18a" },
    ]);
  });

  it("draws a generated AI PNG with cover by default or the requested fit", () => {
    const ctx = fakeContext();
    drawBackgroundLayer(
      ctx as unknown as CanvasRenderingContext2D,
      800,
      1000,
      { kind: "ai", id: "ai_1", prompt: "estudio" },
      image(400, 500),
    );
    expect(ctx.fillStyle).toBe("#cfd8d3");
    expect(ctx.imageSmoothingQuality).toBe("high");
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 1000);

    const contain = fakeContext();
    drawBackgroundLayer(
      contain as unknown as CanvasRenderingContext2D,
      800,
      1000,
      { kind: "ai", id: "ai_2", prompt: "estudio", fit: "contain" },
      image(400, 500),
      "#123456",
    );
    expect(contain.fillStyle).toBe("#123456");
    expect(contain.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 1000);

    const narrow = fakeContext();
    drawBackgroundLayer(
      narrow as unknown as CanvasRenderingContext2D,
      800,
      1000,
      { kind: "ai", id: "ai_3", prompt: "estudio", fit: "contain" },
      image(400, 200),
    );
    expect(narrow.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 300, 800, 400);
  });
});

describe("renderComposition", () => {
  it("clears, sets smoothing and draws background plus transformed subject", () => {
    const ctx = fakeContext();
    renderComposition(ctx as unknown as CanvasRenderingContext2D, {
      ...options({
        background: { kind: "color", value: "#112233" },
        subject: image(),
        transform: { scale: 2, x: 0.25, y: -0.25, rotation: 45, flipX: true },
      }),
    });
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 800, 1000);
    expect(ctx.imageSmoothingEnabled).toBe(true);
    expect(ctx.imageSmoothingQuality).toBe("high");
    expect(ctx.translate).toHaveBeenCalledWith(600, 250);
    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 4);
    expect(ctx.scale).toHaveBeenCalledWith(-1, 1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("works without subject and with explicit geometry", () => {
    const ctx = fakeContext();
    renderComposition(ctx as unknown as CanvasRenderingContext2D, {
      ...options({ background: { kind: "ai", prompt: "x" } }),
      geometry: {
        canvas: { width: 800, height: 1000 },
        subject: { width: 200, height: 200 },
      },
    });
    expect(ctx.drawImage).not.toHaveBeenCalled();
    expect(ctx.fillRect).toHaveBeenCalled();
  });

  it("paints an optional solid matte under the composition", () => {
    const ctx = fakeContext();
    renderComposition(ctx as unknown as CanvasRenderingContext2D, {
      ...options({ background: { kind: "transparent" }, matte: "#ffffff" }),
    });
    expect(ctx.fillStyle).toBe("#ffffff");
    expect(ctx.fillRect).toHaveBeenCalledTimes(1);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);

    const plain = fakeContext();
    renderComposition(plain as unknown as CanvasRenderingContext2D, {
      ...options({ background: { kind: "transparent" } }),
    });
    expect(plain.fillRect).not.toHaveBeenCalled();

    const invalid = fakeContext();
    renderComposition(invalid as unknown as CanvasRenderingContext2D, {
      ...options({ background: { kind: "transparent" }, matte: "no-es-color" }),
    });
    expect(invalid.fillRect).not.toHaveBeenCalled();
  });
});

describe("CompositionRenderer", () => {
  let getContext: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      let context = (this as unknown as { __ctx?: FakeContext }).__ctx;
      if (!context) {
        context = fakeContext();
        (this as unknown as { __ctx?: FakeContext }).__ctx = context;
      }
      return context as unknown as CanvasRenderingContext2D;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  });

  afterEach(() => {
    getContext.mockRestore();
    vi.unstubAllGlobals();
  });

  function contextOf(canvas: HTMLCanvasElement): FakeContext {
    return (canvas as unknown as { __ctx: FakeContext }).__ctx;
  }

  it("caches the background layer between renders and redraws on change", () => {
    const canvas = document.createElement("canvas");
    const renderer = new CompositionRenderer(canvas);
    const subject = image();

    expect(
      renderer.render(options({ background: { kind: "color", value: "#111111" }, subject })),
    ).toBe(true);
    const ctx = contextOf(canvas);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2); // fondo cacheado + sujeto

    expect(
      renderer.render(options({ background: { kind: "color", value: "#111111" }, subject })),
    ).toBe(true);
    // mismo fondo: solo se redibuja el sujeto sobre el canvas cacheado
    expect(ctx.drawImage).toHaveBeenCalledTimes(4);

    expect(
      renderer.render(options({ background: { kind: "color", value: "#222222" }, subject })),
    ).toBe(true);
    expect(ctx.drawImage).toHaveBeenCalledTimes(6);

    expect(
      renderer.render(options({ width: 400, background: { kind: "color", value: "#222222" } })),
    ).toBe(true);
    expect(ctx.drawImage).toHaveBeenCalledTimes(7);

    renderer.dispose();
    renderer.dispose();
  });

  it("caches the background matte and invalidates the cache when it changes", () => {
    const canvas = document.createElement("canvas");
    const originalCreateElement = document.createElement.bind(document);
    let backgroundCanvas: HTMLCanvasElement | null = null;
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const element = originalCreateElement(tag);
      if (tag === "canvas" && !backgroundCanvas) {
        backgroundCanvas = element as HTMLCanvasElement;
      }
      return element;
    });
    try {
      const renderer = new CompositionRenderer(canvas);
      const base = options({
        background: { kind: "transparent" },
        backgroundImage: image(),
      });

      renderer.render({ ...base, matte: "#ffffff" });
      expect(backgroundCanvas).not.toBeNull();
      const bgCtx = contextOf(backgroundCanvas as unknown as HTMLCanvasElement);
      expect(bgCtx.fillStyle).toBe("#ffffff");
      expect(bgCtx.fillRect).toHaveBeenCalledTimes(1);
      expect(bgCtx.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);

      renderer.render({ ...base, matte: "#ffffff" });
      expect(bgCtx.fillRect).toHaveBeenCalledTimes(1);

      renderer.render({ ...base, matte: "#000000" });
      expect(bgCtx.fillRect).toHaveBeenCalledTimes(2);
      expect(bgCtx.fillStyle).toBe("#000000");
      renderer.dispose();
    } finally {
      createSpy.mockRestore();
    }
  });

  it("renders library images with stable source identities", () => {
    const canvas = document.createElement("canvas");
    const renderer = new CompositionRenderer(canvas);
    const bg = image(300, 300);
    const bg2 = image(300, 300);
    const base: RenderOptions = options({
      background: { kind: "library", id: "paper", fit: "cover" },
      backgroundImage: bg,
    });
    renderer.render(base);
    renderer.render({ ...base });
    renderer.render({ ...base, backgroundImage: bg2 });
    renderer.render({ ...base, backgroundImage: null });
    expect(contextOf(canvas).drawImage).toHaveBeenCalled();
    renderer.dispose();
  });

  it("returns false when the canvas context is unavailable or throws", () => {
    const canvas = document.createElement("canvas");
    const renderer = new CompositionRenderer(canvas);
    getContext.mockReturnValueOnce(null);
    expect(renderer.render(options())).toBe(false);

    getContext.mockImplementationOnce(() => {
      throw new Error("no context");
    });
    expect(renderer.render(options())).toBe(false);
  });

  it("falls back to direct rendering when document is unavailable", () => {
    const canvas = document.createElement("canvas");
    const renderer = new CompositionRenderer(canvas);
    vi.stubGlobal("document", undefined);
    expect(
      renderer.render(
        options({
          background: { kind: "color", value: "#334455" },
          subject: image(),
        }),
      ),
    ).toBe(true);
    const ctx = contextOf(canvas);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);
    renderer.dispose();
  });

  it("still renders the subject if the cache canvas has no context", () => {
    const canvas = document.createElement("canvas");
    const renderer = new CompositionRenderer(canvas);
    const originalCreateElement = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const element = originalCreateElement(tag);
      if (tag === "canvas") {
        vi.spyOn(element as HTMLCanvasElement, "getContext").mockReturnValue(null);
      }
      return element;
    });
    try {
      expect(
        renderer.render(
          options({
            background: { kind: "color", value: "#556677" },
            subject: image(),
          }),
        ),
      ).toBe(true);
      const ctx = contextOf(canvas);
      // El dibujo directo sigue ocurriendo sobre el canvas visible.
      expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 800, 1000);
      expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    } finally {
      createSpy.mockRestore();
    }
    renderer.dispose();
  });
});
