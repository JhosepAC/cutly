"use client";

import { useEffect, useRef } from "react";

export interface ClipboardLike {
  readonly files?: ArrayLike<File> | null | undefined;
  readonly items?:
    | ArrayLike<{ readonly kind: string; readonly type: string; getAsFile(): File | null }>
    | null
    | undefined;
}

/** Primer archivo de imagen del portapapeles, o `null` si no hay ninguno. */
export function imageFileFromClipboard(data: ClipboardLike | null | undefined): File | null {
  if (!data) {
    return null;
  }

  for (const file of Array.from(data.files ?? [])) {
    if (file.type.startsWith("image/")) {
      return file;
    }
  }

  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file" || !item.type.startsWith("image/")) {
      continue;
    }
    const file = item.getAsFile();
    if (file) {
      return file;
    }
  }

  return null;
}

/**
 * Pega desde el portapapeles en cualquier punto del workspace. Se ignora el
 * texto y solo se acepta el primer archivo de imagen.
 */
export function useImagePaste(onFile: (file: File) => void, enabled = true): void {
  const handler = useRef(onFile);

  useEffect(() => {
    handler.current = onFile;
  }, [onFile]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    function handlePaste(event: ClipboardEvent): void {
      const file = imageFileFromClipboard(event.clipboardData);
      if (!file) {
        return;
      }
      event.preventDefault();
      handler.current(file);
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [enabled]);
}
