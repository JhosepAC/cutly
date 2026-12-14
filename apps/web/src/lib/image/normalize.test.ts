import type { MockInstance } from "vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAppConfig } from "@/lib/config/schema";
import {
  fitWithin,
  normalizeImage,
  orientationTransform,
  orientedSize,
  paintOriented,
} from "@/lib/image/normalize";

const context = {
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  scale: vi.fn(),
  drawImage: vi.fn(),
};

const createObjectURL = vi.fn(() => "blob:preview");

function fakeBlob(size: number, type: string): Blob {
  return {
    size,
    type,
    arrayBuffer: async () => new Uint8Array([42]).buffer,
  } as unknown as Blob;
}

let toBlob: MockInstance;
let createImageBitmap: MockInstance;

beforeAll(() => {
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
});

beforeEach(() => {
  createObjectURL.mockClear();
  context.save.mockClear();
  context.restore.mockClear();
  context.translate.mockClear();
  context.rotate.mockClear();
  context.scale.mockClear();
  context.drawImage.mockClear();

  createImageBitmap = vi.fn().mockResolvedValue({ width: 120, height: 80, close: vi.fn() });
  vi.stubGlobal("createImageBitmap", createImageBitmap);

  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback, type) => {
    callback(fakeBlob(32, type ?? "image/webp"));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("orientation geometry", () => {
  it("maps every EXIF orientation to a canvas transform", () => {
    expect(orientationTransform(1)).toEqual({ angle: 0, flipX: false, flipY: false, swap: false });
    expect(orientationTransform(2)).toEqual({ angle: 0, flipX: true, flipY: false, swap: false });
    expect(orientationTransform(3)).toEqual({
      angle: 180,
      flipX: false,
      flipY: false,
      swap: false,
    });
    expect(orientationTransform(4)).toEqual({
      angle: 0,
      flipX: false,
      flipY: true,
      swap: false,
    });
    expect(orientationTransform(5)).toEqual({ angle: 90, flipX: false, flipY: true, swap: true });
    expect(orientationTransform(6)).toEqual({ angle: 90, flipX: false, flipY: false, swap: true });
    expect(orientationTransform(7)).toEqual({ angle: 90, flipX: true, flipY: false, swap: true });
    expect(orientationTransform(8)).toEqual({
      angle: 270,
      flipX: false,
      flipY: false,
      swap: true,
    });
    expect(orientationTransform(99)).toEqual({
      angle: 0,
      flipX: false,
      flipY: false,
      swap: false,
    });
  });

  it("swaps dimensions only for rotated orientations", () => {
    expect(orientedSize(120, 80, 1)).toEqual({ width: 120, height: 80 });
    expect(orientedSize(120, 80, 6)).toEqual({ width: 80, height: 120 });
    expect(orientedSize(120, 80, 8)).toEqual({ width: 80, height: 120 });
    expect(orientedSize(-1, 0, 3)).toEqual({ width: 1, height: 1 });
  });

  it("scales down without enlarging", () => {
    expect(fitWithin(4000, 2000, 2048)).toEqual({ width: 2048, height: 1024 });
    expect(fitWithin(1000, 500, 2048)).toEqual({ width: 1000, height: 500 });
    expect(fitWithin(1, 1, 0)).toEqual({ width: 1, height: 1 });
  });

  it("paints with rotation and mirroring", () => {
    paintOriented(
      context as unknown as CanvasRenderingContext2D,
      {} as CanvasImageSource,
      6,
      200,
      100,
    );

    expect(context.translate).toHaveBeenCalledWith(100, 50);
    expect(context.rotate).toHaveBeenCalledWith(Math.PI / 2);
    expect(context.scale).toHaveBeenCalledWith(1, 1);
    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), -50, -100, 100, 200);
    expect(context.save).toHaveBeenCalled();
    expect(context.restore).toHaveBeenCalled();
  });

  it("mirrors and rotates according to orientation 5 and 8", () => {
    paintOriented(
      context as unknown as CanvasRenderingContext2D,
      {} as CanvasImageSource,
      5,
      200,
      100,
    );
    expect(context.rotate).toHaveBeenLastCalledWith(Math.PI / 2);
    expect(context.scale).toHaveBeenLastCalledWith(1, -1);

    paintOriented(
      context as unknown as CanvasRenderingContext2D,
      {} as CanvasImageSource,
      8,
      200,
      100,
    );
    expect(context.rotate).toHaveBeenLastCalledWith((3 * Math.PI) / 2);
  });
});

describe("normalizeImage", () => {
  it("normalizes with browser-applied orientation and a bounded inference copy", async () => {
    const source = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
    const result = await normalizeImage(source, {
      orientation: 6,
      limits: defaultAppConfig.limits,
    });

    expect(result.width).toBe(120);
    expect(result.height).toBe(80);
    expect(result.previewUrl).toBe("blob:preview");
    expect(result.inferenceType).toBe("image/webp");
    expect(Array.from(result.inferenceBytes)).toEqual([42]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("applies EXIF manually when the browser rejects the option", async () => {
    createImageBitmap
      .mockRejectedValueOnce(new Error("unsupported"))
      .mockResolvedValueOnce({ width: 120, height: 80, close: vi.fn() });

    const result = await normalizeImage(new Blob([new Uint8Array([1])]), {
      orientation: 6,
      limits: defaultAppConfig.limits,
    });

    expect(createImageBitmap).toHaveBeenCalledTimes(2);
    expect(createImageBitmap).toHaveBeenNthCalledWith(
      1,
      expect.any(Blob),
      expect.objectContaining({ imageOrientation: "from-image" }),
    );
    expect(createImageBitmap).toHaveBeenNthCalledWith(2, expect.any(Blob));
    expect(result.width).toBe(80);
    expect(result.height).toBe(120);
  });

  it("lowers quality until the inference copy fits the upload limit", async () => {
    let call = 0;
    toBlob.mockImplementation((callback, type) => {
      call += 1;
      const size = call === 1 ? 100 : call === 2 ? 5_000_000 : 100;
      callback(fakeBlob(size, type ?? "image/webp"));
    });

    const result = await normalizeImage(new Blob([new Uint8Array([1])]), {
      orientation: 1,
      limits: defaultAppConfig.limits,
    });

    expect(call).toBeGreaterThan(2);
    expect(result.inferenceBytes.byteLength).toBe(1);
  });

  it("rejects when no encoding fits the upload limit", async () => {
    toBlob.mockImplementation((callback, type) => {
      callback(fakeBlob(10_000_000, type ?? "image/webp"));
    });

    await expect(
      normalizeImage(new Blob([new Uint8Array([1])]), {
        orientation: 1,
        limits: defaultAppConfig.limits,
      }),
    ).rejects.toThrow("No pudimos reducir");
  });

  it("falls back to JPEG when WebP encoding is unavailable", async () => {
    toBlob.mockImplementation((callback, type) => {
      callback(type === "image/webp" ? null : fakeBlob(32, type ?? "image/jpeg"));
    });

    const result = await normalizeImage(new Blob([new Uint8Array([1])]), {
      orientation: 1,
      limits: defaultAppConfig.limits,
    });

    expect(result.inferenceType).toBe("image/jpeg");
  });

  it("fails when createImageBitmap is unavailable or decoding fails", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    await expect(
      normalizeImage(new Blob([new Uint8Array([1])]), {
        orientation: 1,
        limits: defaultAppConfig.limits,
      }),
    ).rejects.toThrow("no puede decodificar");

    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("corrupt")));
    await expect(
      normalizeImage(new Blob([new Uint8Array([1])]), {
        orientation: 1,
        limits: defaultAppConfig.limits,
      }),
    ).rejects.toThrow("corrupt");
  });

  it("fails when the canvas 2D context is unavailable", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(
      normalizeImage(new Blob([new Uint8Array([1])]), {
        orientation: 1,
        limits: defaultAppConfig.limits,
      }),
    ).rejects.toThrow("canvas 2D");
  });
});
