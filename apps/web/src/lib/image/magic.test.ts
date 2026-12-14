import { describe, expect, it } from "vitest";
import { isAnimated, sniffFormat } from "@/lib/image/magic";
import {
  ascii,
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
});
