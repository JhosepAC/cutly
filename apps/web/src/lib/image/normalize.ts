/**
 * Normalización en el navegador (F06).
 *
 * Decodifica con `createImageBitmap`, aplica la orientación EXIF, genera una
 * preview ligera y una copia de inferencia de como máximo 2048 px de lado mayor
 * y 4 MiB. El original nunca se modifica ni sale del navegador en esta fase.
 */

import type { EncodedType, ImageLimits } from "@/lib/image/types";

export const previewMaxEdge = 1600;

const qualities = [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.4] as const;
const scales = [1, 0.85, 0.7, 0.55, 0.4] as const;
const inferenceTypes = ["image/webp", "image/jpeg"] as const;

export interface OrientationTransform {
  readonly angle: 0 | 90 | 180 | 270;
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly swap: boolean;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface NormalizedImage {
  readonly previewUrl: string;
  readonly width: number;
  readonly height: number;
  readonly inferenceBytes: Uint8Array;
  readonly inferenceType: EncodedType;
  readonly inferenceWidth: number;
  readonly inferenceHeight: number;
}

export interface NormalizeOptions {
  readonly orientation: number;
  readonly limits: ImageLimits;
  readonly previewMaxEdge?: number | undefined;
}

function safeDimension(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.max(1, Math.round(value)) : 1;
}

/** Transformación de lienzo equivalente a cada valor EXIF 1–8. */
export function orientationTransform(orientation: number): OrientationTransform {
  switch (orientation) {
    case 2:
      return { angle: 0, flipX: true, flipY: false, swap: false };
    case 3:
      return { angle: 180, flipX: false, flipY: false, swap: false };
    case 4:
      return { angle: 0, flipX: false, flipY: true, swap: false };
    case 5:
      return { angle: 90, flipX: false, flipY: true, swap: true };
    case 6:
      return { angle: 90, flipX: false, flipY: false, swap: true };
    case 7:
      return { angle: 90, flipX: true, flipY: false, swap: true };
    case 8:
      return { angle: 270, flipX: false, flipY: false, swap: true };
    default:
      return { angle: 0, flipX: false, flipY: false, swap: false };
  }
}

/** Dimensiones visibles después de aplicar la orientación. */
export function orientedSize(width: number, height: number, orientation: number): Size {
  const safeWidth = safeDimension(width);
  const safeHeight = safeDimension(height);
  return orientationTransform(orientation).swap
    ? { width: safeHeight, height: safeWidth }
    : { width: safeWidth, height: safeHeight };
}

/** Escala proporcional sin ampliar: la imagen nunca crece por debajo del límite. */
export function fitWithin(width: number, height: number, maxEdge: number): Size {
  const safeWidth = safeDimension(width);
  const safeHeight = safeDimension(height);
  const limit = safeDimension(maxEdge);
  const longest = Math.max(safeWidth, safeHeight);

  if (longest <= limit) {
    return { width: safeWidth, height: safeHeight };
  }

  const ratio = limit / longest;
  return {
    width: Math.max(1, Math.round(safeWidth * ratio)),
    height: Math.max(1, Math.round(safeHeight * ratio)),
  };
}

/**
 * Dibuja la imagen corrigiendo la orientación. Se separa de la codificación
 * para poder probar la geometría sin canvas real.
 */
export function paintOriented(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  orientation: number,
  destinationWidth: number,
  destinationHeight: number,
): void {
  const transform = orientationTransform(orientation);
  const drawWidth = transform.swap ? destinationHeight : destinationWidth;
  const drawHeight = transform.swap ? destinationWidth : destinationHeight;

  context.save();
  context.translate(destinationWidth / 2, destinationHeight / 2);
  if (transform.angle !== 0) {
    context.rotate((transform.angle * Math.PI) / 180);
  }
  context.scale(transform.flipX ? -1 : 1, transform.flipY ? -1 : 1);
  context.drawImage(source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  context.restore();
}

interface DecodedBitmap {
  readonly bitmap: ImageBitmap;
  readonly width: number;
  readonly height: number;
  /** true si el navegador ya aplicó la orientación al decodificar. */
  readonly orientationApplied: boolean;
  readonly close: () => void;
}

async function decodeBitmap(source: Blob): Promise<DecodedBitmap> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("Este navegador no puede decodificar la imagen.");
  }

  try {
    const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
    return {
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      orientationApplied: true,
      close: () => bitmap.close(),
    };
  } catch {
    // Navegadores sin soporte para la opción: decodifica en crudo y aplicamos
    // la transformación EXIF manualmente.
    const bitmap = await createImageBitmap(source);
    return {
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      orientationApplied: false,
      close: () => bitmap.close(),
    };
  }
}

function createCanvas(size: Size): {
  readonly canvas: HTMLCanvasElement;
  readonly context: CanvasRenderingContext2D;
} {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("El canvas 2D no está disponible.");
  }
  return { canvas, context };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("No pudimos codificar la imagen."));
        }
      },
      type,
      quality,
    );
  });
}

function isEncodedType(value: string): value is EncodedType {
  return value === "image/webp" || value === "image/jpeg" || value === "image/png";
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob> {
  try {
    return await canvasToBlob(canvas, type, quality);
  } catch (error) {
    if (type === "image/webp") {
      return canvasToBlob(canvas, "image/jpeg", quality);
    }
    throw error;
  }
}

async function renderPreview(
  decoded: DecodedBitmap,
  orientation: number,
  maxEdge: number,
): Promise<Blob> {
  const effectiveOrientation = decoded.orientationApplied ? 1 : orientation;
  const visible = orientedSize(decoded.width, decoded.height, effectiveOrientation);
  const target = fitWithin(visible.width, visible.height, maxEdge);
  const { canvas, context } = createCanvas(target);
  paintOriented(context, decoded.bitmap, effectiveOrientation, target.width, target.height);

  return encodeCanvas(canvas, "image/webp", 0.82);
}

interface EncodedInference {
  readonly blob: Blob;
  readonly type: EncodedType;
  readonly width: number;
  readonly height: number;
}

async function encodeInference(
  decoded: DecodedBitmap,
  orientation: number,
  limits: ImageLimits,
): Promise<EncodedInference> {
  const effectiveOrientation = decoded.orientationApplied ? 1 : orientation;
  const visible = orientedSize(decoded.width, decoded.height, effectiveOrientation);
  let smallest: EncodedInference | null = null;

  for (const scale of scales) {
    const target = fitWithin(
      visible.width,
      visible.height,
      Math.max(256, Math.round(limits.inferenceMaxEdge * scale)),
    );
    const { canvas, context } = createCanvas(target);
    paintOriented(context, decoded.bitmap, effectiveOrientation, target.width, target.height);

    for (const type of inferenceTypes) {
      for (const quality of qualities) {
        const blob = await encodeCanvas(canvas, type, quality);
        const encodedType = isEncodedType(blob.type) ? blob.type : type;
        const candidate = {
          blob,
          type: encodedType,
          width: target.width,
          height: target.height,
        };

        if (!smallest || candidate.blob.size < smallest.blob.size) {
          smallest = candidate;
        }
        if (candidate.blob.size <= limits.maxUploadBytes) {
          return candidate;
        }
      }
    }
  }

  if (smallest && smallest.blob.size <= limits.maxUploadBytes) {
    return smallest;
  }

  throw new Error("No pudimos reducir la imagen por debajo del límite de envío.");
}

export async function normalizeImage(
  source: Blob,
  options: NormalizeOptions,
): Promise<NormalizedImage> {
  const decoded = await decodeBitmap(source);

  try {
    const effectiveOrientation = decoded.orientationApplied ? 1 : options.orientation;
    const visible = orientedSize(decoded.width, decoded.height, effectiveOrientation);
    const preview = await renderPreview(
      decoded,
      options.orientation,
      options.previewMaxEdge ?? previewMaxEdge,
    );
    const inference = await encodeInference(decoded, options.orientation, options.limits);
    const previewUrl =
      typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(preview)
        : "";

    return {
      previewUrl,
      width: visible.width,
      height: visible.height,
      inferenceBytes: new Uint8Array(await inference.blob.arrayBuffer()),
      inferenceType: inference.type,
      inferenceWidth: inference.width,
      inferenceHeight: inference.height,
    };
  } finally {
    decoded.close();
  }
}
