import { describe, expect, it } from "vitest";
import { defaultAppConfig } from "@/lib/config/schema";
import { validateImageFile } from "@/lib/image/validate";
import type { FileFacts } from "@/lib/image/types";
import {
  gifBytes,
  heicBytes,
  jpegBytes,
  pdfBytes,
  pngBytes,
  svgBytes,
  webpBytes,
} from "@/test-support/images";

const limits = defaultAppConfig.limits;

function facts(
  bytes: Uint8Array,
  overrides: Partial<Pick<FileFacts, "name" | "type" | "size">> = {},
): FileFacts {
  return {
    name: "foto.png",
    type: "image/png",
    size: bytes.byteLength,
    bytes,
    ...overrides,
  };
}

describe("validateImageFile", () => {
  it("accepts valid JPEG, PNG and WebP within limits", () => {
    expect(validateImageFile(facts(jpegBytes(800, 600), { type: "image/jpeg" }), limits)).toEqual({
      ok: true,
      format: "image/jpeg",
      width: 800,
      height: 600,
      orientation: 1,
    });
    expect(validateImageFile(facts(pngBytes(800, 600)), limits)).toMatchObject({
      ok: true,
      format: "image/png",
    });
    expect(
      validateImageFile(facts(webpBytes(800, 600), { type: "image/webp" }), limits),
    ).toMatchObject({ ok: true, format: "image/webp" });
  });

  it("accepts unknown or aliased declared MIME when magic bytes match", () => {
    expect(validateImageFile(facts(jpegBytes(), { type: "image/jpg" }), limits)).toMatchObject({
      ok: true,
    });
    expect(validateImageFile(facts(pngBytes(), { type: "" }), limits)).toMatchObject({
      ok: true,
    });
    expect(
      validateImageFile(facts(pngBytes(), { type: "application/octet-stream" }), limits),
    ).toMatchObject({ ok: true });
  });

  it("rejects files over 15 MB before reading headers", () => {
    const oversized = facts(pngBytes(), { size: limits.maxSourceBytes + 1 });
    expect(validateImageFile(oversized, limits)).toEqual({ ok: false, reason: "size" });
  });

  it("rejects empty files as damaged", () => {
    expect(validateImageFile(facts(new Uint8Array(), { size: 0 }), limits)).toEqual({
      ok: false,
      reason: "damaged",
    });
  });

  it("rejects SVG, HEIC, GIF and unknown documents", () => {
    expect(validateImageFile(facts(svgBytes(), { type: "image/svg+xml" }), limits)).toEqual({
      ok: false,
      reason: "svg",
    });
    expect(validateImageFile(facts(heicBytes(), { type: "image/heic" }), limits)).toEqual({
      ok: false,
      reason: "heic",
    });
    expect(validateImageFile(facts(gifBytes(), { type: "image/gif" }), limits)).toEqual({
      ok: false,
      reason: "animated",
    });
    expect(validateImageFile(facts(pdfBytes(), { type: "image/png" }), limits)).toEqual({
      ok: false,
      reason: "format",
    });
  });

  it("rejects animated PNG and WebP", () => {
    expect(validateImageFile(facts(pngBytes(120, 80, { animated: true })), limits)).toEqual({
      ok: false,
      reason: "animated",
    });
    expect(
      validateImageFile(
        facts(webpBytes(120, 80, { animated: true }), { type: "image/webp" }),
        limits,
      ),
    ).toEqual({ ok: false, reason: "animated" });
  });

  it("rejects a declared MIME that contradicts the magic bytes", () => {
    expect(validateImageFile(facts(pngBytes(), { type: "image/jpeg" }), limits)).toEqual({
      ok: false,
      reason: "format",
    });
    expect(validateImageFile(facts(jpegBytes(), { type: "image/webp" }), limits)).toEqual({
      ok: false,
      reason: "format",
    });
  });

  it("rejects images below 64×64", () => {
    expect(validateImageFile(facts(pngBytes(63, 80)), limits)).toEqual({
      ok: false,
      reason: "dimensions",
    });
    expect(validateImageFile(facts(pngBytes(120, 63)), limits)).toEqual({
      ok: false,
      reason: "dimensions",
    });
  });

  it("rejects images above 20 MP", () => {
    expect(validateImageFile(facts(pngBytes(6000, 4000)), limits)).toEqual({
      ok: false,
      reason: "pixels",
    });
  });

  it("rejects undecodable headers as damaged", () => {
    const truncated = pngBytes(120, 80).subarray(0, 20);
    expect(validateImageFile(facts(truncated), limits)).toEqual({
      ok: false,
      reason: "damaged",
    });
  });

  it("propagates EXIF orientation", () => {
    expect(
      validateImageFile(
        facts(jpegBytes(800, 600, { orientation: 6 }), { type: "image/jpeg" }),
        limits,
      ),
    ).toMatchObject({ ok: true, orientation: 6, width: 800, height: 600 });
  });
});
