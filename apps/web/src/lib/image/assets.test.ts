import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeImageAssetCount,
  getImageAsset,
  registerImageAsset,
  releaseAllImageAssets,
  releaseImageAsset,
} from "@/lib/image/assets";
import { makeSourceImage } from "@/test-support/images";

const revoke = vi.fn();

beforeAll(() => {
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revoke,
    configurable: true,
    writable: true,
  });
});

afterAll(() => {
  releaseAllImageAssets();
});

beforeEach(() => {
  releaseAllImageAssets();
  revoke.mockClear();
});

describe("image asset registry", () => {
  it("registers and exposes an image by id", () => {
    const image = makeSourceImage();
    registerImageAsset(image);

    expect(getImageAsset(image.id)).toBe(image);
    expect(activeImageAssetCount()).toBe(1);
  });

  it("revokes the previous URL when the same id is re-registered", () => {
    const first = makeSourceImage({ id: "same", previewUrl: "blob:first" });
    const second = makeSourceImage({ id: "same", previewUrl: "blob:second" });

    registerImageAsset(first);
    registerImageAsset(second);

    expect(revoke).toHaveBeenCalledWith("blob:first");
    expect(revoke).not.toHaveBeenCalledWith("blob:second");
    expect(getImageAsset("same")).toBe(second);
  });

  it("only revokes a URL that belongs to the registered image", () => {
    const image = makeSourceImage({ id: "one", previewUrl: "blob:real" });
    registerImageAsset(image);

    releaseImageAsset(makeSourceImage({ id: "one", previewUrl: "blob:other" }));
    expect(revoke).not.toHaveBeenCalled();
    expect(activeImageAssetCount()).toBe(1);

    releaseImageAsset(image);
    expect(revoke).toHaveBeenCalledWith("blob:real");
    expect(activeImageAssetCount()).toBe(0);
  });

  it("ignores releasing an undefined image", () => {
    expect(() => releaseImageAsset(undefined)).not.toThrow();
  });

  it("releases every image at once", () => {
    const first = makeSourceImage({ previewUrl: "blob:a" });
    const second = makeSourceImage({ previewUrl: "blob:b" });
    registerImageAsset(first);
    registerImageAsset(second);

    releaseAllImageAssets();

    expect(revoke).toHaveBeenCalledWith("blob:a");
    expect(revoke).toHaveBeenCalledWith("blob:b");
    expect(activeImageAssetCount()).toBe(0);
  });

  it("does not leak across 20 load/release cycles", () => {
    for (let cycle = 0; cycle < 20; cycle += 1) {
      const image = makeSourceImage();
      registerImageAsset(image);
      expect(activeImageAssetCount()).toBe(1);
      releaseImageAsset(image);
      expect(activeImageAssetCount()).toBe(0);
    }

    expect(revoke).toHaveBeenCalledTimes(20);
  });
});
