import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOWNLOAD_REVOKE_DELAY_MS, triggerDownload } from "@/lib/export/download";
import { ExportError } from "@/lib/export/errors";

describe("triggerDownload", () => {
  const blob = new Blob(["contenido"], { type: "image/png" });
  let clickSpy: ReturnType<typeof vi.spyOn>;
  let clicked: { download: string; href: string; rel: string } | null;

  beforeEach(() => {
    vi.useFakeTimers();
    clicked = null;
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:export-url"),
      revokeObjectURL: vi.fn(),
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked = { download: this.download, href: this.href, rel: this.rel };
    });
  });

  afterEach(() => {
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("clicks a temporary anchor and revokes the object URL later", () => {
    triggerDownload(blob, "cutly-20261226-150405-abc.png");

    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual({
      download: "cutly-20261226-150405-abc.png",
      href: "blob:export-url",
      rel: "noopener",
    });
    expect(document.querySelector("a")).toBeNull();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(DOWNLOAD_REVOKE_DELAY_MS - 1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export-url");
  });

  it("reports a failure when the object URL cannot be created", () => {
    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => {
      throw new TypeError("nope");
    });
    let caught: unknown;
    try {
      triggerDownload(blob, "archivo.png");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ExportError);
    expect((caught as ExportError).code).toBe("download_failed");
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it("reports a failure when the click throws and revokes the URL", () => {
    clickSpy.mockImplementationOnce(() => {
      throw new Error("bloqueado");
    });
    let caught: unknown;
    try {
      triggerDownload(blob, "archivo.png");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ExportError);
    expect((caught as ExportError).code).toBe("download_failed");
    expect(document.querySelector("a")).toBeNull();

    vi.advanceTimersByTime(DOWNLOAD_REVOKE_DELAY_MS);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export-url");
  });

  it("ignores revoke errors after the delay", () => {
    vi.mocked(URL.revokeObjectURL).mockImplementationOnce(() => {
      throw new Error("ya revocada");
    });
    triggerDownload(blob, "archivo.png");
    expect(() => vi.advanceTimersByTime(DOWNLOAD_REVOKE_DELAY_MS)).not.toThrow();
  });

  it("fails cleanly when the browser has no DOM download APIs", () => {
    vi.stubGlobal("document", undefined);
    let caught: unknown;
    try {
      triggerDownload(blob, "archivo.png");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ExportError);
    expect((caught as ExportError).code).toBe("download_failed");
  });

  it("fails cleanly when creating the anchor throws", () => {
    const original = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "a") {
        throw new Error("sin anchor");
      }
      return original(tag);
    });
    try {
      expect(() => triggerDownload(blob, "archivo.png")).toThrowError(ExportError);
    } finally {
      spy.mockRestore();
    }
  });
});
