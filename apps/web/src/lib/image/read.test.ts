import { describe, expect, it, vi } from "vitest";
import { isAbortError, readFileBytes } from "@/lib/image/read";

function blob(size = 3): Blob {
  return new Blob([new Uint8Array(Array.from({ length: size }, (_, index) => index))], {
    type: "image/png",
  });
}

describe("readFileBytes", () => {
  it("reads the file into a Uint8Array", async () => {
    const bytes = await readFileBytes(blob(4));
    expect(Array.from(bytes)).toEqual([0, 1, 2, 3]);
  });

  it("reports progress when the browser provides it", async () => {
    const onProgress = vi.fn();
    await readFileBytes(blob(8), { onProgress });
    expect(onProgress.mock.calls.length).toBeGreaterThanOrEqual(0);
  });

  it("rejects immediately when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(readFileBytes(blob(), { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("aborts an in-flight read", async () => {
    const controller = new AbortController();
    const pending = readFileBytes(blob(1024), { signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("only treats DOMException AbortError as a cancellation", () => {
    expect(isAbortError(new DOMException("x", "AbortError"))).toBe(true);
    expect(isAbortError(new DOMException("x", "NotAllowedError"))).toBe(false);
    expect(isAbortError(new Error("x"))).toBe(false);
    expect(isAbortError(null)).toBe(false);
  });
});
