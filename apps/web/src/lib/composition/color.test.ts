import { describe, expect, it } from "vitest";
import { formatHexLabel, hexToRgb, mixHex, normalizeHex, rgbToHex } from "@/lib/composition/color";

describe("color helpers", () => {
  it("normalizes 3 and 6 digit hex with or without #", () => {
    expect(normalizeHex("#abc")).toBe("#aabbcc");
    expect(normalizeHex("ABC")).toBe("#aabbcc");
    expect(normalizeHex("  #C6F24E ")).toBe("#c6f24e");
  });

  it("rejects invalid hex values", () => {
    expect(normalizeHex("")).toBeNull();
    expect(normalizeHex("#12")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("#gggggg")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex("#1234567")).toBeNull();
  });

  it("formats labels and converts to/from rgb", () => {
    expect(formatHexLabel("#abc")).toBe("#AABBCC");
    expect(formatHexLabel("not-a-color")).toBe("NOT-A-COLOR");
    expect(hexToRgb("#ff8000")).toEqual({ r: 255, g: 128, b: 0 });
    expect(hexToRgb("xyz")).toBeNull();
    expect(rgbToHex({ r: 300, g: -5, b: 127.6 })).toBe("#ff0080");
  });

  it("mixes two colors and falls back when one is invalid", () => {
    expect(mixHex("#000000", "#ffffff")).toBe("#808080");
    expect(mixHex("#000000", "#ffffff", 0)).toBe("#000000");
    expect(mixHex("#000000", "#ffffff", 1)).toBe("#ffffff");
    expect(mixHex("xyz", "#abc")).toBe("#ffffff");
    expect(mixHex("#abc", "xyz")).toBe("#aabbcc");
    expect(mixHex("xyz", "nope")).toBe("#ffffff");
  });
});
