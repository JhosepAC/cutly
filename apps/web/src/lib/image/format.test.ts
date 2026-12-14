import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatDimensions,
  formatLabels,
  formatMegabytes,
  formatMegapixels,
} from "@/lib/image/format";

describe("image format helpers", () => {
  it("formats bytes for the UI", () => {
    expect(formatBytes(0)).toBe("0 KB");
    expect(formatBytes(-20)).toBe("0 KB");
    expect(formatBytes(Number.NaN)).toBe("0 KB");
    expect(formatBytes(900)).toBe("1 KB");
    expect(formatBytes(3_400_000)).toBe("3,4 MB");
    expect(formatBytes(15_728_640)).toBe("15,7 MB");
  });

  it("formats dimensions, megapixels and megabytes", () => {
    expect(formatDimensions({ width: 2048, height: 2560 })).toBe("2048 × 2560 px");
    expect(formatMegapixels(20_000_000)).toBe("20 MP");
    expect(formatMegapixels(19_600_000)).toBe("20 MP");
    expect(formatMegabytes(15_728_640)).toBe("15 MB");
  });

  it("labels every accepted input format", () => {
    expect(formatLabels["image/jpeg"]).toBe("JPG");
    expect(formatLabels["image/png"]).toBe("PNG");
    expect(formatLabels["image/webp"]).toBe("WebP");
  });
});
