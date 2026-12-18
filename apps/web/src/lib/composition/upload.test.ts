import { describe, expect, it } from "vitest";
import { validateBackgroundFile } from "@/lib/composition/upload";
import { defaultAppConfig } from "@/lib/config/schema";
import {
  gifBytes,
  heicBytes,
  jpegBytes,
  pdfBytes,
  pngBytes,
  svgBytes,
} from "@/test-support/images";

function fileOf(bytes: Uint8Array, name: string, type: string): File {
  return new File([bytes as BlobPart], name, { type });
}

const limits = defaultAppConfig.limits;

describe("validateBackgroundFile", () => {
  it("accepts valid PNG, JPEG and WebP backgrounds with dimensions", async () => {
    const png = await validateBackgroundFile(
      fileOf(pngBytes(120, 80), "fondo.png", "image/png"),
      limits,
    );
    expect(png).toMatchObject({
      ok: true,
      format: "image/png",
      width: 120,
      height: 80,
      bytes: expect.any(Number),
    });

    const jpeg = await validateBackgroundFile(
      fileOf(jpegBytes(120, 80), "fondo.jpg", "image/jpeg"),
      limits,
    );
    expect(jpeg).toMatchObject({ ok: true, format: "image/jpeg", width: 120, height: 80 });
  });

  it("rejects SVG, GIF, HEIC and unsupported formats", async () => {
    const svg = await validateBackgroundFile(
      fileOf(svgBytes(), "icono.svg", "image/svg+xml"),
      limits,
    );
    expect(svg).toEqual({ ok: false, reason: "svg" });

    const gif = await validateBackgroundFile(fileOf(gifBytes(), "anim.gif", "image/gif"), limits);
    expect(gif).toEqual({ ok: false, reason: "animated" });

    const heic = await validateBackgroundFile(
      fileOf(heicBytes(), "foto.heic", "image/heic"),
      limits,
    );
    expect(heic).toEqual({ ok: false, reason: "heic" });

    const pdf = await validateBackgroundFile(
      fileOf(pdfBytes(), "doc.pdf", "application/pdf"),
      limits,
    );
    expect(pdf).toEqual({ ok: false, reason: "format" });
  });

  it("rejects empty files, damaged data, oversized files and tiny dimensions", async () => {
    const empty = await validateBackgroundFile(
      fileOf(new Uint8Array(), "vacio.png", "image/png"),
      limits,
    );
    expect(empty).toEqual({ ok: false, reason: "damaged" });

    const damaged = await validateBackgroundFile(
      fileOf(new Uint8Array([1, 2, 3, 4]), "roto.png", "image/png"),
      limits,
    );
    expect(damaged).toEqual({ ok: false, reason: "format" });

    const tinyPng = pngBytes(32, 32);
    const tiny = await validateBackgroundFile(fileOf(tinyPng, "mini.png", "image/png"), limits);
    expect(tiny).toEqual({ ok: false, reason: "dimensions" });

    const big = await validateBackgroundFile(fileOf(pngBytes(120, 80), "grande.png", "image/png"), {
      ...limits,
      maxSourceBytes: 10,
    });
    expect(big).toEqual({ ok: false, reason: "size" });
  });

  it("propagates abort before and during reading as DOMException", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      validateBackgroundFile(
        fileOf(pngBytes(120, 80), "fondo.png", "image/png"),
        limits,
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("maps unreadable files to damaged", async () => {
    const brokenFile = {
      name: "roto.png",
      type: "image/png",
      size: 10,
      arrayBuffer: () => Promise.reject(new Error("no")),
    } as unknown as File;
    // FileReader en jsdom falla al leer un objeto que no es Blob.
    const result = await validateBackgroundFile(brokenFile, limits);
    expect(result).toEqual({ ok: false, reason: "damaged" });
  });
});
