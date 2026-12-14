import type { InputFormat } from "@/lib/image/types";

export const formatLabels: Record<InputFormat, string> = {
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WebP",
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 KB";
  }
  if (bytes >= 1_000_000) {
    return `${(bytes / 1_000_000).toFixed(1).replace(".", ",")} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export function formatDimensions(size: {
  readonly width: number;
  readonly height: number;
}): string {
  return `${size.width} × ${size.height} px`;
}

export function formatMegapixels(pixels: number): string {
  return `${Math.round(pixels / 1_000_000)} MP`;
}

export function formatMegabytes(bytes: number): string {
  return `${Math.round(bytes / 1_048_576)} MB`;
}
