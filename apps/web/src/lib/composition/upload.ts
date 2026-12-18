import { readFileBytes } from "@/lib/image/read";
import { validateImageFile } from "@/lib/image/validate";
import type { ImageLimits, InputFormat, InvalidReason } from "@/lib/image/types";

export type BackgroundFileValidation =
  | {
      readonly ok: true;
      readonly format: InputFormat;
      readonly width: number;
      readonly height: number;
      readonly bytes: number;
      readonly orientation: number;
    }
  | { readonly ok: false; readonly reason: InvalidReason };

/**
 * Valida una imagen propia usada como fondo reutilizando el sniffer y los
 * límites de F06 (formato, tamaño, píxeles; SVG/GIF/HEIC rechazados). Los bytes
 * se leen en el navegador y nunca se envían al servidor.
 */
export async function validateBackgroundFile(
  file: File,
  limits: ImageLimits,
  signal?: AbortSignal,
): Promise<BackgroundFileValidation> {
  let bytes: Uint8Array;
  try {
    bytes = await readFileBytes(file, signal ? { signal } : {});
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    return { ok: false, reason: "damaged" };
  }

  if (signal?.aborted) {
    throw new DOMException("Lectura cancelada.", "AbortError");
  }

  let result: ReturnType<typeof validateImageFile>;
  try {
    result = validateImageFile(
      { name: file.name, type: file.type, size: file.size, bytes },
      limits,
    );
  } catch {
    return { ok: false, reason: "damaged" };
  }

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    format: result.format,
    width: result.width,
    height: result.height,
    bytes: file.size,
    orientation: result.orientation,
  };
}
