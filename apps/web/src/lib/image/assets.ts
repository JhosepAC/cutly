/**
 * Registro de imágenes vivas del workspace (F06).
 *
 * Cada `SourceImage` posee una object URL de preview. Este registro es el único
 * punto que las libera para que reemplazar, cancelar o reiniciar no deje URLs
 * ni bitmaps retenidos. La UI no debe revocar URLs por su cuenta.
 */

import type { SourceImage } from "@/lib/image/types";

const assets = new Map<string, SourceImage>();

function revoke(url: string): void {
  if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(url);
  }
}

export function registerImageAsset(image: SourceImage): void {
  const previous = assets.get(image.id);
  if (previous && previous.previewUrl !== image.previewUrl) {
    revoke(previous.previewUrl);
  }
  assets.set(image.id, image);
}

export function getImageAsset(id: string): SourceImage | undefined {
  return assets.get(id);
}

/** Libera una imagen concreta. Si no está registrada, no toca su URL. */
export function releaseImageAsset(image: SourceImage | undefined): void {
  if (!image) {
    return;
  }

  const current = assets.get(image.id);
  if (!current || current.previewUrl !== image.previewUrl) {
    return;
  }

  assets.delete(image.id);
  revoke(image.previewUrl);
}

/** Libera todas las imágenes: al reiniciar, desmontar o dejar el workspace. */
export function releaseAllImageAssets(): void {
  for (const image of assets.values()) {
    revoke(image.previewUrl);
  }
  assets.clear();
}

/** Solo para diagnóstico y tests: cuántas imágenes quedan vivas. */
export function activeImageAssetCount(): number {
  return assets.size;
}
