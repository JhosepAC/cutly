import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLayerImage, useSimulatedSubject } from "@/hooks/use-composition-images";
import type { LayerImage } from "@/lib/composition/renderer";
import { buildSimulatedCutout, loadLayerImage } from "@/lib/composition/subject";

vi.mock("@/lib/composition/subject", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/composition/subject")>();
  return {
    ...actual,
    loadLayerImage: vi.fn(),
    buildSimulatedCutout: vi.fn(),
  };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function canvasLayer(
  width = 16,
  height = 16,
): { readonly layer: LayerImage; readonly canvas: HTMLCanvasElement } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { layer: { source: canvas, width, height }, canvas };
}

const mockLoadLayerImage = vi.mocked(loadLayerImage);
const mockBuildSimulatedCutout = vi.mocked(buildSimulatedCutout);

describe("useLayerImage", () => {
  beforeEach(() => {
    mockLoadLayerImage.mockReset();
    mockBuildSimulatedCutout.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("carga con crossOrigin, libera la capa anterior y el resultado tardío", async () => {
    const first = deferred<LayerImage>();
    const second = deferred<LayerImage>();
    const late = deferred<LayerImage>();
    mockLoadLayerImage
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(late.promise);

    const layerA = canvasLayer();
    const layerB = canvasLayer(24, 24);
    const layerLate = canvasLayer(32, 32);
    const { result, rerender, unmount } = renderHook(
      ({ url }: { url: string | undefined }) => useLayerImage(url, { crossOrigin: true }),
      { initialProps: { url: "blob:a" as string | undefined } },
    );

    expect(mockLoadLayerImage).toHaveBeenCalledWith("blob:a", { crossOrigin: true });
    await act(async () => {
      first.resolve(layerA.layer);
      await first.promise;
    });
    expect(result.current).toBe(layerA.layer);

    rerender({ url: "blob:b" });
    expect(layerA.canvas.width).toBe(0);
    expect(layerA.canvas.height).toBe(0);
    expect(result.current).toBeNull();

    await act(async () => {
      second.resolve(layerB.layer);
      await second.promise;
    });
    expect(result.current).toBe(layerB.layer);

    rerender({ url: "blob:late" });
    expect(layerB.canvas.width).toBe(0);
    rerender({ url: undefined });
    await act(async () => {
      late.resolve(layerLate.layer);
      await late.promise;
      await Promise.resolve();
    });
    expect(layerLate.canvas.width).toBe(0);
    expect(result.current).toBeNull();

    const third = deferred<LayerImage>();
    mockLoadLayerImage.mockReturnValueOnce(third.promise);
    rerender({ url: "blob:c" });
    const layerC = canvasLayer(40, 40);
    await act(async () => {
      third.resolve(layerC.layer);
      await third.promise;
    });
    expect(result.current).toBe(layerC.layer);
    unmount();
    expect(layerC.canvas.width).toBe(0);
    expect(layerC.canvas.height).toBe(0);
  });

  it("limpia el estado si falla la carga y no libera resultados cancelados", async () => {
    const failing = deferred<LayerImage>();
    mockLoadLayerImage.mockReturnValueOnce(failing.promise);
    const { result, rerender } = renderHook(
      ({ url }: { url: string | undefined }) => useLayerImage(url),
      { initialProps: { url: "blob:error" as string | undefined } },
    );
    await act(async () => {
      failing.reject(new Error("fallo"));
      await failing.promise.catch(() => undefined);
    });
    await waitFor(() => expect(result.current).toBeNull());

    const cancelled = deferred<LayerImage>();
    mockLoadLayerImage.mockReturnValue(new Promise<LayerImage>(() => undefined));
    mockLoadLayerImage.mockReturnValueOnce(cancelled.promise);
    rerender({ url: "blob:cancel" });
    rerender({ url: "blob:other" });
    const cancelledLayer = canvasLayer();
    await act(async () => {
      cancelled.resolve(cancelledLayer.layer);
      await cancelled.promise;
      await Promise.resolve();
    });
    expect(cancelledLayer.canvas.width).toBe(0);
  });
});

describe("useSimulatedSubject", () => {
  beforeEach(() => {
    mockLoadLayerImage.mockReset();
    mockBuildSimulatedCutout.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("construye el cutout, libera la imagen base y la capa al cambiar", async () => {
    const image = document.createElement("img");
    image.setAttribute("src", "blob:preview-1");
    const baseLayer: LayerImage = { source: image, width: 100, height: 120 };
    const cutout = canvasLayer(40, 48);
    const cutoutLayer = { ...cutout.layer, key: "img-1:blob:preview-1" };
    mockLoadLayerImage.mockResolvedValueOnce(baseLayer);
    mockBuildSimulatedCutout.mockReturnValueOnce(cutoutLayer);

    const { result, rerender, unmount } = renderHook(
      ({ image: current }: { image: { id: string; previewUrl: string } | undefined }) =>
        useSimulatedSubject(current),
      {
        initialProps: {
          image: { id: "img-1", previewUrl: "blob:preview-1" } as
            { id: string; previewUrl: string } | undefined,
        },
      },
    );

    await waitFor(() => expect(result.current).toBe(cutoutLayer));
    expect(mockLoadLayerImage).toHaveBeenCalledWith("blob:preview-1");
    expect(mockBuildSimulatedCutout).toHaveBeenCalledWith(image, "img-1:blob:preview-1");
    expect(image.getAttribute("src")).toBeNull();

    const next = canvasLayer(20, 20);
    const nextImage = document.createElement("img");
    const nextPending = deferred<LayerImage>();
    mockLoadLayerImage.mockReturnValueOnce(nextPending.promise);
    mockBuildSimulatedCutout.mockReturnValueOnce({
      source: next.canvas,
      width: 20,
      height: 20,
      key: "img-1:blob:preview-2",
    });
    rerender({ image: { id: "img-1", previewUrl: "blob:preview-2" } });
    expect(cutout.canvas.width).toBe(0);
    expect(cutout.canvas.height).toBe(0);
    expect(result.current).toBeNull();

    await act(async () => {
      nextPending.resolve({ source: nextImage, width: 20, height: 20 });
      await nextPending.promise;
    });
    await waitFor(() => expect(result.current?.source).toBe(next.canvas));
    unmount();
    expect(next.canvas.width).toBe(0);
  });

  it("usa la capa original cuando no hay cutout o la fuente no es una imagen", async () => {
    const image = document.createElement("img");
    image.setAttribute("src", "blob:preview");
    const baseLayer: LayerImage = { source: image, width: 80, height: 90 };
    mockLoadLayerImage.mockResolvedValueOnce(baseLayer);
    mockBuildSimulatedCutout.mockReturnValueOnce(null);

    const { result, unmount } = renderHook(
      ({ image: current }: { image: { id: string; previewUrl: string } | undefined }) =>
        useSimulatedSubject(current),
      {
        initialProps: {
          image: { id: "img-2", previewUrl: "blob:preview" } as
            { id: string; previewUrl: string } | undefined,
        },
      },
    );

    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.source).toBe(image);
    expect(result.current).toMatchObject({ key: "img-2:blob:preview", width: 80, height: 90 });
    expect(image.getAttribute("src")).toBe("blob:preview");
    unmount();
    expect(image.getAttribute("src")).toBeNull();

    const canvasSource = canvasLayer(30, 30);
    mockLoadLayerImage.mockResolvedValueOnce({
      source: canvasSource.canvas,
      width: 30,
      height: 30,
    });
    const second = renderHook(() =>
      useSimulatedSubject({ id: "img-3", previewUrl: "blob:preview-3" }),
    );
    await waitFor(() => expect(second.result.current?.source).toBe(canvasSource.canvas));
    expect(mockBuildSimulatedCutout).toHaveBeenCalledTimes(1);
    second.unmount();
    expect(canvasSource.canvas.width).toBe(0);
  });

  it("ignora cargas canceladas, rechazos y cambios a imagen ausente", async () => {
    const pending = deferred<LayerImage>();
    mockLoadLayerImage.mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook(
      ({ image: current }: { image: { id: string; previewUrl: string } | undefined }) =>
        useSimulatedSubject(current),
      {
        initialProps: {
          image: { id: "img-4", previewUrl: "blob:late" } as
            { id: string; previewUrl: string } | undefined,
        },
      },
    );
    rerender({ image: undefined });
    const lateLayer = canvasLayer();
    await act(async () => {
      pending.resolve(lateLayer.layer);
      await pending.promise;
      await Promise.resolve();
    });
    expect(lateLayer.canvas.width).toBe(0);
    expect(result.current).toBeNull();

    mockLoadLayerImage.mockRejectedValueOnce(new Error("roto"));
    rerender({ image: { id: "img-5", previewUrl: "blob:broken" } });
    await waitFor(() => expect(result.current).toBeNull());
  });
});
