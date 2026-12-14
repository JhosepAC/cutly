import { fireEvent, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { imageFileFromClipboard, useImagePaste } from "@/hooks/use-image-paste";

function file(name = "pegada.png", type = "image/png"): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type });
}

function paste(clipboardData: unknown): void {
  fireEvent.paste(window, { clipboardData });
}

describe("imageFileFromClipboard", () => {
  it("returns the first image file in the clipboard", () => {
    const text = file("notas.txt", "text/plain");
    const image = file();

    expect(imageFileFromClipboard({ files: [text, image] })).toBe(image);
  });

  it("falls back to clipboard items for images", () => {
    const image = file("item.png");

    expect(
      imageFileFromClipboard({
        files: [],
        items: [
          { kind: "string", type: "text/plain", getAsFile: () => null },
          { kind: "file", type: "image/png", getAsFile: () => image },
        ],
      }),
    ).toBe(image);
  });

  it("ignores browsers that provide no image", () => {
    expect(imageFileFromClipboard(null)).toBeNull();
    expect(imageFileFromClipboard(undefined)).toBeNull();
    expect(imageFileFromClipboard({ files: [file("a.txt", "text/plain")] })).toBeNull();
    expect(
      imageFileFromClipboard({
        items: [{ kind: "file", type: "application/pdf", getAsFile: () => null }],
      }),
    ).toBeNull();
  });
});

describe("useImagePaste", () => {
  it("calls the handler with a pasted image and prevents the default", () => {
    const onFile = vi.fn();
    renderHook(() => useImagePaste(onFile));

    const pasted = file();
    const event = new Event("paste", { cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files: [pasted] } });
    window.dispatchEvent(event);

    expect(onFile).toHaveBeenCalledWith(pasted);
    expect(event.defaultPrevented).toBe(true);
  });

  it("ignores text and non-image files", () => {
    const onFile = vi.fn();
    renderHook(() => useImagePaste(onFile));

    paste({ files: [file("notas.txt", "text/plain")] });

    expect(onFile).not.toHaveBeenCalled();
  });

  it("does nothing while disabled", () => {
    const onFile = vi.fn();
    renderHook(() => useImagePaste(onFile, false));

    paste({ files: [file()] });

    expect(onFile).not.toHaveBeenCalled();
  });

  it("always calls the latest handler", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ handler }) => useImagePaste(handler), {
      initialProps: { handler: first },
    });

    rerender({ handler: second });
    paste({ files: [file()] });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("removes the listener on unmount", () => {
    const onFile = vi.fn();
    const { unmount } = renderHook(() => useImagePaste(onFile));

    unmount();
    paste({ files: [file()] });

    expect(onFile).not.toHaveBeenCalled();
  });
});
