/**
 * Pipeline de preparación de una imagen (F06): leer → validar → normalizar.
 *
 * No conoce React ni el store. Devuelve un resultado discriminado para que la
 * UI distinga entre un rechazo accionable y un fallo inesperado. La cancelación
 * se propaga como `AbortError` para no confundirla con un archivo dañado.
 */

import { isAbortError, readFileBytes } from "@/lib/image/read";
import { normalizeImage } from "@/lib/image/normalize";
import { validateImageFile } from "@/lib/image/validate";
import type { ImageLimits, InvalidReason, SourceImage } from "@/lib/image/types";

export interface PrepareOptions {
  readonly limits: ImageLimits;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((progress: number) => void) | undefined;
}

export type PrepareResult =
  | { readonly ok: true; readonly image: SourceImage }
  | { readonly ok: false; readonly reason: InvalidReason };

function abortError(): DOMException {
  return new DOMException("Preparación cancelada.", "AbortError");
}

function newImageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function prepareImageFile(
  file: File,
  options: PrepareOptions,
): Promise<PrepareResult> {
  let bytes: Uint8Array;

  try {
    bytes = await readFileBytes(file, {
      signal: options.signal,
      onProgress: options.onProgress,
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    return { ok: false, reason: "damaged" };
  }

  if (options.signal?.aborted) {
    throw abortError();
  }

  let validation: ReturnType<typeof validateImageFile>;
  try {
    validation = validateImageFile(
      { name: file.name, type: file.type, size: file.size, bytes },
      options.limits,
    );
  } catch {
    return { ok: false, reason: "damaged" };
  }

  if (!validation.ok) {
    return { ok: false, reason: validation.reason };
  }

  try {
    const normalized = await normalizeImage(file, {
      orientation: validation.orientation,
      limits: options.limits,
    });

    if (options.signal?.aborted) {
      if (normalized.previewUrl && typeof URL !== "undefined") {
        URL.revokeObjectURL(normalized.previewUrl);
      }
      throw abortError();
    }

    return {
      ok: true,
      image: {
        id: newImageId(),
        name: file.name,
        width: normalized.width,
        height: normalized.height,
        bytes: file.size,
        type: validation.format,
        previewUrl: normalized.previewUrl,
        inferenceBytes: normalized.inferenceBytes,
        inferenceType: normalized.inferenceType,
        inferenceWidth: normalized.inferenceWidth,
        inferenceHeight: normalized.inferenceHeight,
      },
    };
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    return { ok: false, reason: "damaged" };
  }
}
