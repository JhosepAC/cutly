import { describe, expect, it } from "vitest";
import { readExifOrientation } from "@/lib/image/exif";
import { jpegBytes, pngBytes, webpBytes } from "@/test-support/images";

describe("readExifOrientation", () => {
  it("reads orientation from JPEG EXIF (little and big endian)", () => {
    expect(readExifOrientation(jpegBytes(120, 80, { orientation: 6 }), "image/jpeg")).toBe(6);
    expect(
      readExifOrientation(jpegBytes(120, 80, { orientation: 8, little: false }), "image/jpeg"),
    ).toBe(8);
  });

  it("reads orientation from PNG eXIf and WebP EXIF", () => {
    expect(readExifOrientation(pngBytes(120, 80, { orientation: 3 }), "image/png")).toBe(3);
    expect(readExifOrientation(webpBytes(120, 80, { orientation: 5 }), "image/webp")).toBe(5);
  });

  it("defaults to 1 when there is no EXIF", () => {
    expect(readExifOrientation(jpegBytes(), "image/jpeg")).toBe(1);
    expect(readExifOrientation(pngBytes(), "image/png")).toBe(1);
    expect(readExifOrientation(webpBytes(), "image/webp")).toBe(1);
  });

  it("defaults to 1 for malformed or out-of-range metadata", () => {
    expect(readExifOrientation(jpegBytes(120, 80, { orientation: 9 }), "image/jpeg")).toBe(1);
    expect(readExifOrientation(jpegBytes(120, 80, { orientation: 0 }), "image/jpeg")).toBe(1);
    expect(
      readExifOrientation(
        Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 1, 2, 3, 4, 5, 6]),
        "image/jpeg",
      ),
    ).toBe(1);
  });

  it("ignores a TIFF block with the wrong byte order", () => {
    const bytes = jpegBytes(120, 80, { orientation: 6 });
    const index = bytes.findIndex((value) => value === 0x49);
    const broken = Uint8Array.from(bytes);
    broken[index + 1] = 0x58;
    expect(readExifOrientation(broken, "image/jpeg")).toBe(1);
  });
});
