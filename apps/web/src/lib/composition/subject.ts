import type { LayerImage } from "@/lib/composition/renderer";

export interface SimulatedSubject extends LayerImage {
  readonly key: string;
}

const MAX_SUBJECT_EDGE = 1024;

/**
 * Libera la superficie subyacente de una capa (canvas/bitmap) cuando ya no se
 * usa. Es idempotente y segura con fuentes simuladas en tests.
 */
export function disposeLayerImage(image: LayerImage | null | undefined): void {
  if (!image) {
    return;
  }
  const source = image.source as unknown;
  try {
    if (typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement) {
      source.width = 0;
      source.height = 0;
      return;
    }
    if (typeof OffscreenCanvas !== "undefined" && source instanceof OffscreenCanvas) {
      source.width = 0;
      source.height = 0;
      return;
    }
    if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) {
      source.close();
      return;
    }
    if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
      source.onload = null;
      source.onerror = null;
      source.removeAttribute("src");
    }
  } catch {
    // La liberación es best-effort; nunca debe romper la UI ni la exportación.
  }
}

export function loadLayerImage(
  url: string,
  options: { readonly crossOrigin?: boolean } = {},
): Promise<LayerImage> {
  return new Promise((resolve, reject) => {
    if (typeof Image === "undefined") {
      reject(new Error("Image no disponible."));
      return;
    }
    const image = new Image();
    if (options.crossOrigin) {
      image.crossOrigin = "anonymous";
    }
    image.decoding = "async";
    image.onload = () => {
      resolve({
        source: image,
        width: image.naturalWidth || image.width || 1,
        height: image.naturalHeight || image.height || 1,
      });
    };
    image.onerror = () => reject(new Error("No se pudo cargar la imagen de fondo."));
    image.src = url;
  });
}

/**
 * Recorte simulado del sujeto para F10: usa la imagen normalizada y aplica una
 * máscara elíptica con borde suave en un canvas con alpha. El pipeline real de
 * IA (F08/F09) sustituirá esta máscara sin cambiar el contrato de capas.
 */
export function buildSimulatedCutout(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  key: string,
): SimulatedSubject | null {
  if (typeof document === "undefined") {
    return null;
  }
  const naturalWidth =
    image instanceof HTMLImageElement
      ? image.naturalWidth || image.width
      : image instanceof HTMLCanvasElement
        ? image.width
        : image.width;
  const naturalHeight =
    image instanceof HTMLImageElement
      ? image.naturalHeight || image.height
      : image instanceof HTMLCanvasElement
        ? image.height
        : image.height;
  if (!naturalWidth || !naturalHeight) {
    return null;
  }
  const scale = Math.min(1, MAX_SUBJECT_EDGE / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    return null;
  }
  if (!ctx) {
    return null;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);

  ctx.globalCompositeOperation = "destination-in";
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(width / 2, height / 2);
  const mask = ctx.createRadialGradient(0, 0.04, 0.42, 0, 0.04, 1.03);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(0.78, "rgba(0,0,0,1)");
  mask.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = mask;
  ctx.beginPath();
  ctx.arc(0, 0, 1.03, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";

  return { source: canvas, width, height, key };
}
