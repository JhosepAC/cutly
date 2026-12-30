/**
 * Validación de un archivo antes de decodificarlo (F06).
 *
 * Orden deliberado: tamaño → magic bytes → animación → MIME declarado →
 * dimensiones/píxeles. Nada de esto confía en la extensión del archivo. La
 * decodificación real se comprueba después, en el pipeline.
 */

import { readImageSize } from "@/lib/image/dimensions";
import { readExifOrientation } from "@/lib/image/exif";
import { hasValidContainer, isAnimated, sniffFormat, type SniffedFormat } from "@/lib/image/magic";
import type { FileFacts, ImageLimits, InputFormat, InvalidReason } from "@/lib/image/types";

const MIME_BY_SNIFF: Partial<Record<SniffedFormat, InputFormat>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const DECLARED_ALIASES: Record<string, InputFormat> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
};

export type ValidationResult =
  | {
      readonly ok: true;
      readonly format: InputFormat;
      readonly width: number;
      readonly height: number;
      readonly orientation: number;
    }
  | { readonly ok: false; readonly reason: InvalidReason };

function declaredFormat(type: string): InputFormat | null | undefined {
  const normalized = type.trim().toLowerCase();
  if (normalized === "" || normalized === "application/octet-stream") {
    return null;
  }
  return DECLARED_ALIASES[normalized] ?? (normalized as InputFormat);
}

export function validateImageFile(facts: FileFacts, limits: ImageLimits): ValidationResult {
  const actualBytes = facts.bytes.byteLength;
  if (facts.size > limits.maxSourceBytes || actualBytes > limits.maxSourceBytes) {
    return { ok: false, reason: "size" };
  }
  if (facts.size <= 0 || actualBytes <= 0) {
    return { ok: false, reason: "damaged" };
  }
  // El tamaño declarado debe coincidir con los bytes reales; si no, el archivo
  // está manipulado o se leyó de forma inconsistente.
  if (facts.size !== actualBytes) {
    return { ok: false, reason: "damaged" };
  }

  const sniffed = sniffFormat(facts.bytes);
  if (sniffed === "svg") {
    return { ok: false, reason: "svg" };
  }
  if (sniffed === "heic") {
    return { ok: false, reason: "heic" };
  }
  if (sniffed === "gif") {
    return { ok: false, reason: "animated" };
  }

  const containerFormat =
    sniffed === "png" || sniffed === "webp" || sniffed === "jpeg" ? sniffed : null;
  const format = containerFormat ? MIME_BY_SNIFF[containerFormat] : undefined;
  if (!containerFormat || !format) {
    return { ok: false, reason: "format" };
  }

  if (!hasValidContainer(facts.bytes, containerFormat)) {
    return { ok: false, reason: "damaged" };
  }

  if (
    (containerFormat === "png" || containerFormat === "webp") &&
    isAnimated(facts.bytes, containerFormat)
  ) {
    return { ok: false, reason: "animated" };
  }

  const declared = declaredFormat(facts.type);
  if (declared !== null && declared !== undefined && declared !== format) {
    return { ok: false, reason: "format" };
  }

  const size = readImageSize(facts.bytes, format);
  if (!size) {
    return { ok: false, reason: "damaged" };
  }
  if (
    !Number.isSafeInteger(size.width) ||
    !Number.isSafeInteger(size.height) ||
    size.width <= 0 ||
    size.height <= 0
  ) {
    return { ok: false, reason: "damaged" };
  }
  if (size.width < limits.minWidth || size.height < limits.minHeight) {
    return { ok: false, reason: "dimensions" };
  }
  const pixels = size.width * size.height;
  if (!Number.isSafeInteger(pixels) || pixels > limits.maxInputPixels) {
    return { ok: false, reason: "pixels" };
  }

  return {
    ok: true,
    format,
    width: size.width,
    height: size.height,
    orientation: readExifOrientation(facts.bytes, format),
  };
}
