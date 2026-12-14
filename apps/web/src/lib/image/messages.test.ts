import { describe, expect, it } from "vitest";
import { defaultAppConfig } from "@/lib/config/schema";
import { invalidMessage } from "@/lib/image/messages";
import type { InvalidReason } from "@/lib/image/types";

const limits = defaultAppConfig.limits;
const reasons: readonly InvalidReason[] = [
  "format",
  "svg",
  "heic",
  "animated",
  "size",
  "pixels",
  "dimensions",
  "damaged",
];

describe("invalidMessage", () => {
  it("returns actionable copy for every reason", () => {
    for (const reason of reasons) {
      const message = invalidMessage(reason, limits);
      expect(message.title.length).toBeGreaterThan(0);
      expect(message.body.length).toBeGreaterThan(0);
      expect(message.title).not.toBe(message.body);
    }
  });

  it("mentions the configured limits", () => {
    expect(invalidMessage("size", limits).title).toContain("15 MB");
    expect(invalidMessage("pixels", limits).title).toContain("20 MP");
    expect(invalidMessage("dimensions", limits).body).toContain("64 × 64 px");
  });

  it("explains the conversion for rejected formats", () => {
    expect(invalidMessage("svg", limits).body).toContain("PNG");
    expect(invalidMessage("heic", limits).body).toContain("JPG");
    expect(invalidMessage("animated", limits).body).toContain("PNG");
    expect(invalidMessage("format", limits).body).toContain("JPG");
  });
});
