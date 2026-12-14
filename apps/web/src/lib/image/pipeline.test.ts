import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAppConfig } from "@/lib/config/schema";
import { prepareImageFile } from "@/lib/image/pipeline";
import { pngBytes, svgBytes } from "@/test-support/images";

const { normalizeImage } = vi.hoisted(() => ({ normalizeImage: vi.fn() }));

vi.mock("@/lib/image/normalize", () => ({ normalizeImage }));

const limits = defaultAppConfig.limits;

const revoke = vi.fn();

beforeAll(() => {
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revoke,
    configurable: true,
    writable: true,
  });
});

beforeEach(() => {
  normalizeImage.mockReset();
  revoke.mockClear();
});

const normalized = {
  previewUrl: "blob:preview",
  width: 120,
  height: 80,
  inferenceBytes: new Uint8Array([9, 8, 7]),
  inferenceType: "image/webp" as const,
  inferenceWidth: 120,
  inferenceHeight: 80,
};

function imageFile(name = "foto.png", bytes = pngBytes(120, 80)) {
  return new File([Uint8Array.from(bytes)], name, { type: "image/png" });
}

describe("prepareImageFile", () => {
  it("reads, validates and normalizes a valid image", async () => {
    normalizeImage.mockResolvedValue(normalized);
    const file = imageFile();

    const result = await prepareImageFile(file, { limits });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.image).toMatchObject({
      name: "foto.png",
      width: 120,
      height: 80,
      bytes: file.size,
      type: "image/png",
      previewUrl: "blob:preview",
      inferenceType: "image/webp",
      inferenceWidth: 120,
      inferenceHeight: 80,
    });
    expect(Array.from(result.image.inferenceBytes)).toEqual([9, 8, 7]);
    expect(result.image.id.length).toBeGreaterThan(0);
    expect(normalizeImage).toHaveBeenCalledWith(file, {
      orientation: 1,
      limits,
    });
  });

  it("reports actionable reasons without normalizing", async () => {
    normalizeImage.mockReset();
    const svg = new File([Uint8Array.from(svgBytes())], "icono.svg", { type: "image/svg+xml" });
    const truncated = imageFile("roto.png", pngBytes(120, 80).subarray(0, 20));

    await expect(prepareImageFile(svg, { limits })).resolves.toEqual({
      ok: false,
      reason: "svg",
    });
    await expect(prepareImageFile(truncated, { limits })).resolves.toEqual({
      ok: false,
      reason: "damaged",
    });
    expect(normalizeImage).not.toHaveBeenCalled();
  });

  it("rejects files over the size limit before normalizing", async () => {
    normalizeImage.mockReset();
    const file = imageFile();
    Object.defineProperty(file, "size", { value: limits.maxSourceBytes + 1 });

    await expect(prepareImageFile(file, { limits })).resolves.toEqual({
      ok: false,
      reason: "size",
    });
    expect(normalizeImage).not.toHaveBeenCalled();
  });

  it("propagates a pre-aborted signal as AbortError", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      prepareImageFile(imageFile(), { limits, signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("discards the preview URL when cancelled during normalization", async () => {
    const controller = new AbortController();
    normalizeImage.mockImplementation(async () => {
      controller.abort();
      return normalized;
    });

    await expect(
      prepareImageFile(imageFile(), { limits, signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });

    expect(revoke).toHaveBeenCalledWith("blob:preview");
  });

  it("maps an unexpected normalization failure to damaged", async () => {
    normalizeImage.mockRejectedValue(new Error("boom"));

    await expect(prepareImageFile(imageFile(), { limits })).resolves.toEqual({
      ok: false,
      reason: "damaged",
    });
  });

  it("reports read progress to the UI", async () => {
    normalizeImage.mockResolvedValue(normalized);
    const onProgress = vi.fn();

    await prepareImageFile(imageFile(), { limits, onProgress });

    expect(onProgress).toHaveBeenCalled();
  });
});
