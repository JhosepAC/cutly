import { describe, expect, it } from "vitest";
import { hasValidContainer, isAnimated, sniffFormat } from "@/lib/image/magic";
import {
  ascii,
  concat,
  gifBytes,
  heicBytes,
  jpegBytes,
  pdfBytes,
  pngBytes,
  svgBytes,
  webpBytes,
} from "@/test-support/images";

describe("sniffFormat", () => {
  it("detects the supported formats by magic bytes", () => {
    expect(sniffFormat(jpegBytes())).toBe("jpeg");
    expect(sniffFormat(pngBytes())).toBe("png");
    expect(sniffFormat(webpBytes())).toBe("webp");
  });

  it("detects the formats rejected for security or scope", () => {
    expect(sniffFormat(gifBytes())).toBe("gif");
    expect(sniffFormat(heicBytes())).toBe("heic");
    expect(sniffFormat(svgBytes())).toBe("svg");
  });

  it("detects SVG wrapped in XML or doctype declarations", () => {
    expect(sniffFormat(new TextEncoder().encode('<?xml version="1.0"?><svg></svg>'))).toBe("svg");
    expect(sniffFormat(new TextEncoder().encode("<!DOCTYPE svg><svg></svg>"))).toBe("svg");
    expect(sniffFormat(new TextEncoder().encode("\uFEFF  <svg></svg>"))).toBe("svg");
  });

  it("returns unknown for documents and empty files", () => {
    expect(sniffFormat(pdfBytes())).toBe("unknown");
    expect(sniffFormat(new Uint8Array())).toBe("unknown");
    expect(sniffFormat(Uint8Array.from(ascii("not an image")))).toBe("unknown");
  });

  it("does not confuse a RIFF file that is not WebP", () => {
    const riffWav = Uint8Array.from([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WAVE")]);
    expect(sniffFormat(riffWav)).toBe("unknown");
  });
});

describe("isAnimated", () => {
  it("detects animated PNG via acTL", () => {
    expect(isAnimated(pngBytes(120, 80, { animated: true }), "png")).toBe(true);
    expect(isAnimated(pngBytes(120, 80), "png")).toBe(false);
  });

  it("detects animated WebP with VP8X flag or ANIM chunk", () => {
    expect(isAnimated(webpBytes(120, 80, { animated: true }), "webp")).toBe(true);
    expect(isAnimated(webpBytes(120, 80), "webp")).toBe(false);
  });

  it("handles malformed chunk lengths without looping", () => {
    const malformedPng = concat(
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      ascii("\u0000\u0000\u0000\u0000IHDR"),
    );
    expect(isAnimated(malformedPng, "png")).toBe(false);
    expect(
      isAnimated(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]), "webp"),
    ).toBe(false);
  });
});

describe("hasValidContainer", () => {
  it("accepts complete JPEG, PNG and WebP fixtures", () => {
    expect(hasValidContainer(pngBytes(120, 80), "png")).toBe(true);
    expect(hasValidContainer(jpegBytes(120, 80), "jpeg")).toBe(true);
    expect(hasValidContainer(webpBytes(120, 80), "webp")).toBe(true);
  });

  it("rejects trailing polyglot data", () => {
    const suffix = Uint8Array.from(ascii("<html>polyglot</html>"));
    expect(hasValidContainer(concat(pngBytes(), suffix), "png")).toBe(false);
    expect(hasValidContainer(concat(jpegBytes(), suffix), "jpeg")).toBe(false);
    expect(hasValidContainer(concat(webpBytes(), suffix), "webp")).toBe(false);
  });

  it("rejects truncated containers", () => {
    expect(hasValidContainer(pngBytes().subarray(0, 30), "png")).toBe(false);
    expect(hasValidContainer(jpegBytes().subarray(0, 10), "jpeg")).toBe(false);
    expect(hasValidContainer(webpBytes().subarray(0, 20), "webp")).toBe(false);
  });

  it("rejects PNG without IHDR or with an inconsistent IEND", () => {
    const missingIhdr = concat(
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      ascii("\u0000\u0000\u0000\u0000IEND"),
      [0, 0, 0, 0],
    );
    expect(hasValidContainer(missingIhdr, "png")).toBe(false);
    const png = pngBytes();
    expect(hasValidContainer(concat(png, new Uint8Array([0])), "png")).toBe(false);
  });
});
