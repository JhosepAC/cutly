import type { LayerImage } from "@/lib/composition/renderer";
import {
  clampTransform,
  subjectPlacement,
  type CompositionGeometry,
} from "@/lib/composition/transform";
import type { Transform } from "@/lib/composition/model";
import { createAbortError } from "@/lib/export/errors";
import {
  DEFAULT_REFINEMENT_DESPILL,
  DEFAULT_REFINEMENT_EPS,
  DEFAULT_REFINEMENT_RADIUS,
  DEFAULT_REFINEMENT_STRENGTH,
  refineRgbaGuided,
  type GuidedRefinementOptions,
} from "@/lib/export/refinement";
import { EXPORT_MAX_EDGE, EXPORT_MAX_PIXELS } from "@/lib/export/options";

/** El refinado guiado solo aplica por encima de la máscara nativa 2048. */
export const HIGH_RESOLUTION_REFINE_EDGE = 2048;

const REFINEMENT_OPTIONS: GuidedRefinementOptions = {
  radius: DEFAULT_REFINEMENT_RADIUS,
  eps: DEFAULT_REFINEMENT_EPS,
  strength: DEFAULT_REFINEMENT_STRENGTH,
  despillStrength: DEFAULT_REFINEMENT_DESPILL,
};

function isDrawableSubject(subject: LayerImage | null | undefined): subject is LayerImage {
  if (!subject || !subject.source || subject.width <= 0 || subject.height <= 0) {
    return false;
  }
  const source = subject.source as unknown;
  if (typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement) {
    return true;
  }
  if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
    return true;
  }
  if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) {
    return true;
  }
  if (typeof OffscreenCanvas !== "undefined" && source instanceof OffscreenCanvas) {
    return true;
  }
  return false;
}

export function shouldRefineHighResolution(
  width: number,
  height: number,
  subject: LayerImage | null | undefined,
): boolean {
  return Math.max(width, height) > HIGH_RESOLUTION_REFINE_EDGE && isDrawableSubject(subject);
}

interface RefinementWorkerLike {
  onmessage:
    ((event: MessageEvent<{ readonly id: number; readonly buffer: ArrayBuffer }>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(
    message: {
      readonly id: number;
      readonly buffer: ArrayBuffer;
      readonly width: number;
      readonly height: number;
    },
    transfer: Transferable[],
  ): void;
  terminate(): void;
}

let nextWorkerId = 1;

async function refineInWorker(
  image: ImageData,
  width: number,
  height: number,
  signal?: AbortSignal,
): Promise<Uint8ClampedArray | null> {
  if (typeof Worker === "undefined") {
    return null;
  }
  let worker: RefinementWorkerLike;
  try {
    worker = new Worker(new URL("./refinement.worker.ts", import.meta.url), {
      type: "module",
    }) as unknown as RefinementWorkerLike;
  } catch {
    return null;
  }

  const id = nextWorkerId;
  nextWorkerId += 1;
  const buffer = image.data.buffer as ArrayBuffer;
  return await new Promise<Uint8ClampedArray | null>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      worker.onmessage = null;
      worker.onerror = null;
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
    };
    const finish = (value: Uint8ClampedArray | null, error?: unknown) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (error !== undefined) {
        reject(error);
      } else {
        resolve(value);
      }
    };
    const onAbort = () => finish(null, createAbortError());
    if (signal?.aborted) {
      finish(null, createAbortError());
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    worker.onmessage = (event) => {
      if (event.data.id !== id) {
        return;
      }
      finish(new Uint8ClampedArray(event.data.buffer));
    };
    worker.onerror = () => {
      finish(null, new Error("refinement_worker_failed"));
    };
    try {
      worker.postMessage({ id, buffer, width, height }, [buffer]);
    } catch (error) {
      finish(null, error);
    }
  });
}

/**
 * Refina un `ImageData` en Web Worker con fallback al hilo principal cuando no
 * hay Workers disponibles. Si el worker falla o se aborta, propaga el error
 * para que el llamador reintente en el hilo principal con una copia fresca del
 * lienzo (el buffer transferido puede estar desprendido).
 */
export async function refineImageData(
  image: ImageData,
  width: number,
  height: number,
  signal?: AbortSignal,
): Promise<Uint8ClampedArray | null> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const workerResult = await refineInWorker(image, width, height, signal);
  if (workerResult) {
    return workerResult;
  }
  if (signal?.aborted) {
    throw createAbortError();
  }
  return refineRgbaGuided({ data: image.data, width, height }, REFINEMENT_OPTIONS);
}

export interface RefineSubjectContext {
  readonly width: number;
  readonly height: number;
  readonly geometry: CompositionGeometry;
  readonly transform: Transform;
}

/**
 * Escala el sujeto al tamaño de colocación en el export y aplica el refinado
 * guiado de alpha + despill. Usa un canvas DOM (no `OffscreenCanvas`) para no
 * interferir con el canvas principal de exportación y libera su superficie si
 * algo falla.
 */
export async function refineSubjectForExport(
  subject: LayerImage | null | undefined,
  context: RefineSubjectContext,
  signal?: AbortSignal,
): Promise<LayerImage | null> {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return null;
  }
  if (!isDrawableSubject(subject)) {
    return null;
  }
  if (signal?.aborted) {
    throw createAbortError();
  }

  const safeTransform = clampTransform(context.transform, context.geometry);
  const placement = subjectPlacement(context.geometry, safeTransform);
  let width = Math.max(1, Math.round(placement.width));
  let height = Math.max(1, Math.round(placement.height));
  const maxEdgeScale = Math.min(
    1,
    EXPORT_MAX_EDGE / Math.max(width, height),
    Math.sqrt(EXPORT_MAX_PIXELS / (width * height)),
  );
  if (maxEdgeScale < 1) {
    width = Math.max(1, Math.floor(width * maxEdgeScale));
    height = Math.max(1, Math.floor(height * maxEdgeScale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const release = () => {
    canvas.width = 0;
    canvas.height = 0;
  };

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  } catch {
    ctx = null;
  }
  if (!ctx) {
    release();
    return null;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  try {
    ctx.drawImage(subject.source, 0, 0, width, height);
  } catch {
    release();
    return null;
  }

  const readFresh = (): ImageData | null => {
    try {
      return ctx.getImageData(0, 0, width, height);
    } catch {
      return null;
    }
  };

  let output: Uint8ClampedArray | null = null;
  const first = readFresh();
  if (!first) {
    release();
    return null;
  }
  try {
    output = await refineImageData(first, width, height, signal);
  } catch (error) {
    if (signal?.aborted) {
      release();
      throw isAbortErrorLike(error) ? error : createAbortError();
    }
    // Caída del worker: reintentamos en el hilo principal con datos frescos.
    const fresh = readFresh();
    if (fresh) {
      output = refineRgbaGuided({ data: fresh.data, width, height }, REFINEMENT_OPTIONS);
    }
  }

  if (signal?.aborted) {
    release();
    throw createAbortError();
  }
  if (!output) {
    release();
    return null;
  }
  try {
    const buffer = output.buffer as ArrayBuffer;
    const refined = new ImageData(
      new Uint8ClampedArray(buffer, output.byteOffset, output.length),
      width,
      height,
    );
    ctx.putImageData(refined, 0, 0);
  } catch {
    release();
    return null;
  }
  return { source: canvas, width, height };
}

function isAbortErrorLike(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { readonly name?: unknown }).name === "AbortError"
  );
}
