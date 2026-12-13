import { describe, expect, it } from "vitest";
import {
  backgroundCss,
  backgroundLabel,
  formatBytes,
  formatDimensions,
  invalidImage,
  largeImage,
  sampleImage,
} from "@/components/workspace/mock-flow";
import { formatClock } from "@/components/workspace/workspace-panel";

describe("mock-flow helpers", () => {
  it("formats bytes and dimensions", () => {
    expect(formatBytes(sampleImage.bytes)).toBe("3,4 MB");
    expect(formatBytes(900)).toBe("1 KB");
    expect(formatDimensions(sampleImage)).toBe("2048 × 2560 px");
    expect(largeImage.bytes).toBeGreaterThan(15_000_000);
    expect(invalidImage.name).toContain("danado");
  });

  it("maps every background kind to CSS", () => {
    expect(backgroundCss({ kind: "transparent" }).className).toContain("checker");
    expect(backgroundCss({ kind: "color", value: "#fff" }).style).toEqual({
      backgroundColor: "#fff",
    });
    expect(backgroundCss({ kind: "gradient", value: "linear-gradient(red, blue)" }).style).toEqual({
      backgroundImage: "linear-gradient(red, blue)",
    });
    expect(backgroundCss({ kind: "library", id: "paper" }).style).toEqual({
      backgroundColor: "#e8e4d8",
    });
    expect(backgroundCss({ kind: "library", id: "missing" }).style).toEqual({
      backgroundColor: "#cfd8d3",
    });
    expect(backgroundCss({ kind: "ai", prompt: "x" }).style.backgroundImage).toContain("gradient");
  });

  it("labels every background kind", () => {
    expect(backgroundLabel({ kind: "transparent" })).toContain("transparencia");
    expect(backgroundLabel({ kind: "color", value: "#c6f24e" })).toBe("Color #C6F24E");
    expect(backgroundLabel({ kind: "gradient", value: "x" })).toBe("Degradado");
    expect(backgroundLabel({ kind: "library", id: "paper" })).toBe("Papel");
    expect(backgroundLabel({ kind: "library", id: "missing" })).toBe("Biblioteca");
    expect(backgroundLabel({ kind: "ai", prompt: "x" })).toBe("Fondo generado por IA");
  });

  it("formats the rate-limit countdown", () => {
    expect(formatClock(119)).toBe("01:59");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-5)).toBe("00:00");
  });
});
