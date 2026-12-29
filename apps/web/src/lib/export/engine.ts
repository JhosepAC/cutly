import type { Background, Transform } from "@/lib/composition/model";
import type { LayerImage } from "@/lib/composition/renderer";
import { renderComposition } from "@/lib/composition/renderer";
import { disposeLayerImage } from "@/lib/composition/subject";
import { refineSubjectForExport, shouldRefineHighResolution } from "@/lib/export/high-resolution";
import {
  createAbortError,
  ExportError,
  isAbortError,
  isExportError,
  type ExportErrorCode,
} from "@/lib/export/errors";
import {
  buildExportFilename,
  EXPORT_FORMATS,
  EXPORT_MATTE,
  EXPORT_MAX_EDGE,
  EXPORT_QUALITY_DEFAULT,
  normalizeExportQuality,
  resolveExportDimensions,
  type ExportDimensions,
  type ExportFormat,
  type ExportSize,
} from "@/lib/export/options";

export interface ExportResult {
  readonly blob: Blob;
  readonly filename: string;
  readonly format: ExportFormat;
  readonly mime: string;
  readonly width: number;
  readonly height: number;
  /** Dimensiones solicitadas tras aplicar los límites de tamaño. */
  readonly requestedWidth: number;
  readonly requestedHeight: number;
  /** `true` si el navegador obligó a reducir el tamaño durante la exportación. */
  readonly reduced: boolean;
  readonly quality: number | null;
  readonly bytes: number;
}

export interface CompositionExportRequest {
  readonly image: ExportDimensions;
  readonly background: Background;
  readonly transform: Transform;
  readonly backgroundImage?: LayerImage | null | undefined;
  readonly subject?: LayerImage | null | undefined;
  readonly fallbackColor?: string | undefined;
  readonly format: ExportFormat;
  readonly size: ExportSize;
  readonly quality?: number | undefined;
  readonly maxEdge?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((progress: number) => void) | undefined;
  readonly now?: Date | undefined;
  readonly random?: (() => number) | undefined;
  /** Libera la superficie del canvas al terminar cada intento (uso en app). */
  readonly releaseSurface?: boolean | undefined;
}

const AUTO_REDUCE_SCALES = [1, 0.75, 0.5, 0.35] as const;

interface CanvasSurface {
  readonly kind: "offscreen" | "dom";
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}

function errorName(error: unknown): string {
  if (typeof error === "object" && error !== null && "name" in error) {
    const name = (error as { readonly name?: unknown }).name;
    return typeof name === "string" ? name : "";
  }
  return "";
}

function errorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { readonly message?: unknown }).message;
    return typeof message === "string" ? message : "";
  }
  return "";
}

function isSecurityLike(error: unknown): boolean {
  return errorName(error) === "SecurityError";
}

function isLimitLike(error: unknown): boolean {
  if (error instanceof RangeError) {
    return true;
  }
  const name = errorName(error);
  if (name === "QuotaExceededError" || name === "InvalidStateError") {
    return true;
  }
  return /(quota|out of memory|memory|too large|exceed|limit|dimension|canvas.*size)/i.test(
    errorMessage(error),
  );
}

function classifyRenderError(error: unknown): ExportError {
  if (isExportError(error)) {
    return error;
  }
  if (isSecurityLike(error)) {
    return new ExportError(
      "tainted_canvas",
      "El navegador bloqueó la lectura del lienzo por seguridad.",
      error,
    );
  }
  if (isLimitLike(error)) {
    return new ExportError("canvas_limit", "El lienzo supera el límite del navegador.", error);
  }
  return new ExportError("encode_failed", "No se pudo componer la imagen en el lienzo.", error);
}

function classifyEncodeError(error: unknown): ExportError {
  if (isExportError(error)) {
    return error;
  }
  if (isSecurityLike(error)) {
    return new ExportError(
      "tainted_canvas",
      "El navegador bloqueó la lectura del lienzo por seguridad.",
      error,
    );
  }
  if (isLimitLike(error)) {
    return new ExportError("canvas_limit", "El navegador no pudo codificar este tamaño.", error);
  }
  return new ExportError("encode_failed", "El navegador no pudo codificar la imagen.", error);
}

function releaseCanvasSurface(surface: CanvasSurface): void {
  try {
    const canvas = surface.canvas as { width: number; height: number };
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Algunos mocks o navegadores antiguos no permiten redimensionar; el GC
    // liberará la superficie igualmente.
  }
}

function createCanvasSurface(width: number, height: number): CanvasSurface {
  if (typeof OffscreenCanvas !== "undefined") {
    let offscreen: OffscreenCanvas | null = null;
    try {
      offscreen = new OffscreenCanvas(width, height);
    } catch (error) {
      if (isSecurityLike(error)) {
        throw classifyEncodeError(error);
      }
      if (isLimitLike(error) || error instanceof RangeError) {
        throw new ExportError("canvas_limit", "El lienzo supera el límite del navegador.", error);
      }
      offscreen = null;
    }
    if (offscreen && typeof offscreen.convertToBlob === "function") {
      let ctx: OffscreenCanvasRenderingContext2D | null = null;
      try {
        ctx = offscreen.getContext("2d");
      } catch (error) {
        if (isSecurityLike(error)) {
          throw classifyEncodeError(error);
        }
        if (isLimitLike(error)) {
          throw new ExportError("canvas_limit", "El lienzo supera el límite del navegador.", error);
        }
        ctx = null;
      }
      if (ctx) {
        return { kind: "offscreen", canvas: offscreen, ctx };
      }
    }
  }

  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    throw new ExportError("canvas_unavailable", "No hay un lienzo disponible para exportar.");
  }

  let canvas: HTMLCanvasElement;
  try {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
  } catch (error) {
    if (isSecurityLike(error)) {
      throw classifyEncodeError(error);
    }
    if (isLimitLike(error)) {
      throw new ExportError("canvas_limit", "El lienzo supera el límite del navegador.", error);
    }
    throw new ExportError(
      "canvas_unavailable",
      "No se pudo crear el lienzo de exportación.",
      error,
    );
  }

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch (error) {
    if (isSecurityLike(error)) {
      throw classifyEncodeError(error);
    }
    if (isLimitLike(error)) {
      throw new ExportError("canvas_limit", "El lienzo supera el límite del navegador.", error);
    }
    throw new ExportError("canvas_unavailable", "No se pudo preparar el contexto 2D.", error);
  }
  if (!ctx) {
    throw new ExportError("canvas_unavailable", "El navegador no ofreció un contexto 2D.");
  }
  return { kind: "dom", canvas, ctx };
}

function encodeSurface(
  surface: CanvasSurface,
  mime: string,
  quality: number | null,
): Promise<Blob> {
  if (surface.kind === "offscreen") {
    const offscreen = surface.canvas as OffscreenCanvas;
    if (typeof offscreen.convertToBlob !== "function") {
      return Promise.reject(
        new ExportError("encode_failed", "El navegador no pudo codificar la imagen."),
      );
    }
    try {
      const options = quality === null ? { type: mime } : { type: mime, quality };
      return Promise.resolve(offscreen.convertToBlob(options)).catch((error: unknown) => {
        throw classifyEncodeError(error);
      });
    } catch (error) {
      return Promise.reject(classifyEncodeError(error));
    }
  }

  const canvas = surface.canvas as HTMLCanvasElement;
  if (typeof canvas.toBlob !== "function") {
    return Promise.reject(
      new ExportError("encode_failed", "El navegador no pudo codificar la imagen."),
    );
  }
  return new Promise<Blob>((resolve, reject) => {
    const callback = (blob: Blob | null) => {
      if (!blob) {
        reject(new ExportError("encode_failed", "El navegador no pudo codificar la imagen."));
        return;
      }
      resolve(blob);
    };
    try {
      if (quality === null) {
        canvas.toBlob(callback, mime);
      } else {
        canvas.toBlob(callback, mime, quality);
      }
    } catch (error) {
      reject(classifyEncodeError(error));
    }
  });
}

function validateBlobType(blob: Blob, format: ExportFormat): void {
  if (typeof blob.size !== "number" || blob.size <= 0) {
    throw new ExportError("encode_failed", "El archivo generado está vacío.");
  }
  const type = typeof blob.type === "string" ? blob.type.trim().toLowerCase() : "";
  if (!type) {
    return;
  }
  const expected = EXPORT_FORMATS[format].mime;
  if (format === "jpg" && (type === "image/jpeg" || type === "image/jpg")) {
    return;
  }
  if (format === "webp" && type !== expected) {
    throw new ExportError(
      "unsupported_format",
      `El navegador no puede exportar WebP (devolvió ${blob.type || "un tipo desconocido"}).`,
    );
  }
  if (format !== "webp" && type !== expected) {
    throw new ExportError(
      "encode_failed",
      `El archivo generado no tiene el formato esperado (${blob.type || "desconocido"}).`,
    );
  }
}

function waitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(createAbortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) {
          reject(createAbortError());
        } else {
          resolve(value);
        }
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(signal.aborted ? createAbortError() : error);
      },
    );
  });
}

function ensureNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

const REDUCIBLE_CODES: ReadonlySet<ExportErrorCode> = new Set<ExportErrorCode>([
  "canvas_limit",
  "encode_failed",
  "canvas_unavailable",
]);

function asExportError(error: unknown): ExportError {
  if (isExportError(error)) {
    return error;
  }
  return classifyEncodeError(error);
}

function safeSubjectSize(request: CompositionExportRequest): ExportDimensions {
  const width = Number.isFinite(request.image.width) ? request.image.width : 1;
  const height = Number.isFinite(request.image.height) ? request.image.height : 1;
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

/**
 * Exporta la composición 4:5 a PNG/JPG/WebP en memoria y devuelve el Blob listo
 * para descargar. No sube nada: el canvas se redibuja a la resolución elegida,
 * se aplana el JPG sobre blanco y, si el dispositivo falla por límites de
 * canvas (Safari/iOS), se reintenta automáticamente con un tamaño menor.
 */
export async function runCompositionExport(
  request: CompositionExportRequest,
): Promise<ExportResult> {
  const { format, size, signal } = request;
  ensureNotAborted(signal);

  const info = EXPORT_FORMATS[format];
  const requested = resolveExportDimensions(
    request.image,
    size,
    request.maxEdge ?? EXPORT_MAX_EDGE,
  );
  const quality = normalizeExportQuality(format, request.quality ?? EXPORT_QUALITY_DEFAULT);
  const matte = format === "jpg" ? EXPORT_MATTE : undefined;
  const subjectGeometry = safeSubjectSize(request);

  let lastProgress = -1;
  function report(progress: number): void {
    if (progress <= lastProgress) {
      return;
    }
    lastProgress = progress;
    request.onProgress?.(progress);
  }

  report(10);
  ensureNotAborted(signal);

  let lastError: ExportError | null = null;
  for (const scale of AUTO_REDUCE_SCALES) {
    ensureNotAborted(signal);
    const width = Math.max(1, Math.floor(requested.width * scale));
    const height = Math.max(1, Math.floor(requested.height * scale));

    let surface: CanvasSurface | null = null;
    let refinedSubject: LayerImage | null = null;
    try {
      surface = createCanvasSurface(width, height);
      ensureNotAborted(signal);

      let subject = request.subject ?? null;
      if (shouldRefineHighResolution(width, height, subject)) {
        refinedSubject = await refineSubjectForExport(
          subject,
          {
            width,
            height,
            geometry: {
              canvas: { width, height },
              subject: subjectGeometry,
            },
            transform: request.transform,
          },
          signal,
        );
        if (refinedSubject) {
          subject = refinedSubject;
          report(35);
        }
        ensureNotAborted(signal);
      }

      try {
        renderComposition(surface.ctx as unknown as CanvasRenderingContext2D, {
          width,
          height,
          background: request.background,
          backgroundImage: request.backgroundImage,
          subject,
          geometry: {
            canvas: { width, height },
            subject: subjectGeometry,
          },
          transform: request.transform,
          fallbackColor: request.fallbackColor,
          matte,
        });
      } catch (error) {
        throw classifyRenderError(error);
      } finally {
        // La capa refinada ya está dibujada: liberar su canvas antes de codificar.
        disposeLayerImage(refinedSubject);
        refinedSubject = null;
      }
      ensureNotAborted(signal);
      report(55);

      const blob = await waitWithAbort(
        encodeSurface(surface, info.mime, quality === null ? null : quality / 100),
        signal,
      );
      ensureNotAborted(signal);
      validateBlobType(blob, format);

      report(90);
      const result: ExportResult = {
        blob,
        filename: buildExportFilename(format, { now: request.now, random: request.random }),
        format,
        mime: info.mime,
        width,
        height,
        requestedWidth: requested.width,
        requestedHeight: requested.height,
        reduced: width !== requested.width || height !== requested.height,
        quality,
        bytes: blob.size,
      };
      report(100);
      return result;
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) {
        throw isAbortError(error) ? error : createAbortError();
      }
      const classified = asExportError(error);
      if (!REDUCIBLE_CODES.has(classified.code)) {
        throw classified;
      }
      lastError = classified;
    } finally {
      disposeLayerImage(refinedSubject);
      if (surface && request.releaseSurface) {
        releaseCanvasSurface(surface);
      }
    }
  }

  throw lastError ?? new ExportError("encode_failed", "No se pudo exportar la imagen.");
}
