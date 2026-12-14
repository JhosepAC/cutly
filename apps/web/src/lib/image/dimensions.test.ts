import { describe, expect, it } from "vitest";
import { readImageSize } from "@/lib/image/dimensions";
import { ascii, jpegBytes, pngBytes, webpBytes } from "@/test-support/images";

describe("readImageSize", () => {
  it("reads JPEG dimensions from the SOF segment", () => {
    expect(readImageSize(jpegBytes(640, 480), "image/jpeg")).toEqual({
      width: 640,
      height: 480,
    });
  });

  it("reads PNG dimensions from IHDR", () => {
    expect(readImageSize(pngBytes(1024, 768), "image/png")).toEqual({
      width: 1024,
      height: 768,
    });
  });

  it("reads WebP dimensions from VP8X, VP8L and VP8 headers", () => {
    expect(readImageSize(webpBytes(800, 600, { kind: "VP8X" }), "image/webp")).toEqual({
      width: 800,
      height: 600,
    });
    expect(readImageSize(webpBytes(800, 600, { kind: "VP8L" }), "image/webp")).toEqual({
      width: 800,
      height: 600,
    });
    expect(readImageSize(webpBytes(800, 600, { kind: "VP8" }), "image/webp")).toEqual({
      width: 800,
      height: 600,
    });
  });

  it("returns null for malformed or truncated headers", () => {
    expect(readImageSize(new Uint8Array(), "image/png")).toBeNull();
    expect(readImageSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), "image/png")).toBeNull();
    expect(readImageSize(jpegBytes(10, 10).subarray(0, 6), "image/jpeg")).toBeNull();
    expect(readImageSize(webpBytes(10, 10).subarray(0, 20), "image/webp")).toBeNull();
    expect(
      readImageSize(
        Uint8Array.from([
          ...ascii("RIFF"),
          0,
          0,
          0,
          0,
          ...ascii("WEBP"),
          ...ascii("NOPE"),
          0,
          0,
          0,
          0,
        ]),
        "image/webp",
      ),
    ).toBeNull();
  });

  it("rejects zero dimensions", () => {
    expect(readImageSize(pngBytes(0, 80), "image/png")).toBeNull();
    expect(readImageSize(jpegBytes(120, 0), "image/jpeg")).toBeNull();
  });
});
