import { describe, expect, it } from "vitest";
import {
  buildExportFilename,
  clampExportQuality,
  estimateExportBytes,
  EXPORT_FORMATS,
  EXPORT_MAX_EDGE,
  EXPORT_MAX_PIXELS,
  EXPORT_QUALITY_DEFAULT,
  normalizeExportQuality,
  resolveExportDimensions,
  sanitizeExportToken,
} from "@/lib/export/options";

describe("export formats and quality", () => {
  it("declares MIME, extension and capabilities per format", () => {
    expect(EXPORT_FORMATS.png).toMatchObject({
      mime: "image/png",
      extension: "png",
      supportsAlpha: true,
      supportsQuality: false,
    });
    expect(EXPORT_FORMATS.jpg).toMatchObject({
      mime: "image/jpeg",
      extension: "jpg",
      supportsAlpha: false,
      supportsQuality: true,
    });
    expect(EXPORT_FORMATS.webp).toMatchObject({
      mime: "image/webp",
      extension: "webp",
      supportsAlpha: true,
      supportsQuality: true,
    });
  });

  it("clamps quality to 70–100 and defaults invalid values to 90", () => {
    expect(EXPORT_QUALITY_DEFAULT).toBe(90);
    expect(clampExportQuality(Number.NaN)).toBe(90);
    expect(clampExportQuality(Number.POSITIVE_INFINITY)).toBe(90);
    expect(clampExportQuality(10)).toBe(70);
    expect(clampExportQuality(200)).toBe(100);
    expect(clampExportQuality(89.6)).toBe(90);
    expect(clampExportQuality(70)).toBe(70);
    expect(clampExportQuality(100)).toBe(100);
  });

  it("only sends quality to lossy encoders", () => {
    expect(normalizeExportQuality("png", 80)).toBeNull();
    expect(normalizeExportQuality("jpg", 80)).toBe(80);
    expect(normalizeExportQuality("jpg", 10)).toBe(70);
    expect(normalizeExportQuality("webp", 101)).toBe(100);
  });
});

describe("resolveExportDimensions", () => {
  it("keeps the original composition scale within the limits", () => {
    expect(resolveExportDimensions({ width: 2048, height: 2560 }, "original")).toEqual({
      width: 2048,
      height: 2560,
    });
    expect(resolveExportDimensions({ width: 400, height: 500 }, "original")).toEqual({
      width: 400,
      height: 500,
    });
    // La composición siempre es 4:5, así que una fuente cuadrada escala por el lado que más pide.
    expect(resolveExportDimensions({ width: 1000, height: 1000 }, "original")).toEqual({
      width: 1000,
      height: 1250,
    });
  });

  it("sizes 2048 px by the longest edge", () => {
    expect(resolveExportDimensions({ width: 2048, height: 2560 }, "2048")).toEqual({
      width: 1638,
      height: 2048,
    });
  });

  it("caps Alta (16 MP) to the maximum edge without exceeding area limits", () => {
    const high = resolveExportDimensions({ width: 6000, height: 7500 }, "high");
    expect(high).toEqual({ width: 3276, height: 4096 });
    expect(Math.max(high.width, high.height)).toBeLessThanOrEqual(EXPORT_MAX_EDGE);
    expect(high.width * high.height).toBeLessThanOrEqual(EXPORT_MAX_PIXELS);
    expect(EXPORT_MAX_EDGE).toBe(4096);
    expect(EXPORT_MAX_PIXELS).toBe(16_000_000);
  });

  it("clamps huge originals to the max edge and area", () => {
    const huge = resolveExportDimensions({ width: 12_000, height: 15_000 }, "original");
    expect(huge).toEqual({ width: 3276, height: 4096 });
  });

  it("respects a smaller configured maxEdge and sanitizes invalid inputs", () => {
    const limited = resolveExportDimensions({ width: 2048, height: 2560 }, "2048", 1024);
    expect(Math.max(limited.width, limited.height)).toBeLessThanOrEqual(1024);
    expect(limited.width * limited.height).toBeLessThanOrEqual(EXPORT_MAX_PIXELS);

    const highLimited = resolveExportDimensions({ width: 1, height: 1 }, "high", 1000);
    expect(Math.max(highLimited.width, highLimited.height)).toBeLessThanOrEqual(1000);

    const invalidSource = resolveExportDimensions({ width: 0, height: Number.NaN }, "original");
    expect(invalidSource).toEqual({ width: 1, height: 1 });

    const invalidEdge = resolveExportDimensions(
      { width: 2048, height: 2560 },
      "original",
      Number.NaN,
    );
    expect(invalidEdge).toEqual({ width: 2048, height: 2560 });

    const hugeEdge = resolveExportDimensions({ width: 2048, height: 2560 }, "original", 99_999);
    expect(hugeEdge).toEqual({ width: 2048, height: 2560 });
  });
});

describe("estimateExportBytes", () => {
  it("returns a deterministic estimate per format and quality", () => {
    expect(estimateExportBytes(0, 1000, "png")).toBe(0);
    expect(estimateExportBytes(Number.NaN, 1000, "png")).toBe(0);
    expect(estimateExportBytes(1000, 1000, "png")).toBe(550_000);
    expect(estimateExportBytes(1000, 1000, "jpg")).toBe(120_000);
    expect(estimateExportBytes(1000, 1000, "jpg", 100)).toBe(133_333);
    expect(estimateExportBytes(1000, 1000, "webp", 70)).toBe(62_222);
    expect(estimateExportBytes(10.9, 10.9, "png")).toBe(55);
  });
});

describe("buildExportFilename", () => {
  const fixedDate = new Date(Date.UTC(2026, 11, 26, 15, 4, 5));

  it("builds a descriptive UTC name with the right extension", () => {
    expect(buildExportFilename("png", { now: fixedDate, random: () => 0.5 })).toBe(
      "cutly-20261226-150405-7fffff.png",
    );
    expect(buildExportFilename("jpg", { now: fixedDate, random: () => 0 })).toBe(
      "cutly-20261226-150405-0.jpg",
    );
    expect(buildExportFilename("webp", { now: fixedDate, random: () => 1 })).toBe(
      "cutly-20261226-150405-fffffe.webp",
    );
  });

  it("normalizes invalid dates and random values", () => {
    expect(
      buildExportFilename("png", { now: new Date(Number.NaN), random: () => Number.NaN }),
    ).toBe("cutly-19700101-000000-0.png");
    expect(buildExportFilename("png", { now: fixedDate, random: () => -5 })).toBe(
      "cutly-20261226-150405-0.png",
    );
    expect(
      buildExportFilename("png", { now: fixedDate, random: () => Number.POSITIVE_INFINITY }),
    ).toBe("cutly-20261226-150405-0.png");
    expect(buildExportFilename("png", { now: fixedDate, random: () => 99 })).toBe(
      "cutly-20261226-150405-fffffe.png",
    );
  });

  it("uses the current time by default and never includes unsafe characters", () => {
    const name = buildExportFilename("png");
    expect(name).toMatch(/^cutly-\d{8}-\d{6}-[a-z0-9]{1,8}\.png$/);
  });

  it("sanitizes tokens to lowercase alphanumerics with a fallback", () => {
    expect(sanitizeExportToken("AB-cd_99!!")).toBe("abcd99");
    expect(sanitizeExportToken("!!", 8)).toBe("000000");
    expect(sanitizeExportToken("ABCDEFGHIJ", 3)).toBe("abc");
    expect(sanitizeExportToken("x", 0)).toBe("x");
  });
});
