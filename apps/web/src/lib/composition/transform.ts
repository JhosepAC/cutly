import {
  COMPOSITION_HEIGHT,
  COMPOSITION_WIDTH,
  defaultTransform,
  type BackgroundFit,
  type Transform,
} from "@/lib/composition/model";

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface CompositionGeometry {
  readonly canvas: Size;
  /** Dimensiones naturales del sujeto recortado. */
  readonly subject: Size;
}

export interface SubjectPlacement {
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly flipX: boolean;
}

export interface BackgroundRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

export const SUBJECT_FIT_MARGIN = 0.9;
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;
export const MIN_ROTATION = -180;
export const MAX_ROTATION = 180;
export const MIN_VISIBLE_FRACTION = 0.2;

export function createGeometry(subject: Size): CompositionGeometry {
  return {
    canvas: { width: COMPOSITION_WIDTH, height: COMPOSITION_HEIGHT },
    subject: {
      width: Math.max(1, subject.width),
      height: Math.max(1, subject.height),
    },
  };
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/** Escala del sujeto para que quepa completo con un margen del 10 %. */
export function fitScale(subject: Size, canvas: Size, margin = SUBJECT_FIT_MARGIN): number {
  const safeMargin = clamp(margin, 0, 1, SUBJECT_FIT_MARGIN);
  return (
    Math.min(
      canvas.width / Math.max(1, subject.width),
      canvas.height / Math.max(1, subject.height),
    ) * safeMargin
  );
}

/** Escala del sujeto para cubrir todo el lienzo (puede recortar). */
export function coverScale(subject: Size, canvas: Size): number {
  return Math.max(
    canvas.width / Math.max(1, subject.width),
    canvas.height / Math.max(1, subject.height),
  );
}

export function offsetLimits(
  transform: Transform,
  geometry: CompositionGeometry,
): { readonly maxX: number; readonly maxY: number } {
  const { canvas, subject } = geometry;
  const base = fitScale(subject, canvas) * transform.scale;
  const width = subject.width * base;
  const height = subject.height * base;
  const radians = (Math.abs(transform.rotation) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  // Caja envolvente tras rotación para que el límite sea conservador.
  const boxWidth = width * cos + height * sin;
  const boxHeight = width * sin + height * cos;
  const keepWidth = Math.min(canvas.width, boxWidth) * MIN_VISIBLE_FRACTION;
  const keepHeight = Math.min(canvas.height, boxHeight) * MIN_VISIBLE_FRACTION;
  return {
    maxX: Math.max(0, (canvas.width + boxWidth) / 2 - keepWidth) / canvas.width,
    maxY: Math.max(0, (canvas.height + boxHeight) / 2 - keepHeight) / canvas.height,
  };
}

export function clampTransform(transform: Transform, geometry: CompositionGeometry): Transform {
  const scale = clamp(transform.scale, MIN_SCALE, MAX_SCALE, 1);
  const rotation = clamp(transform.rotation, MIN_ROTATION, MAX_ROTATION, 0);
  const normalized: Transform = {
    scale,
    x: Number.isFinite(transform.x) ? transform.x : 0,
    y: Number.isFinite(transform.y) ? transform.y : 0,
    rotation,
    flipX: Boolean(transform.flipX),
  };
  const limits = offsetLimits(normalized, geometry);
  return {
    ...normalized,
    x: clamp(normalized.x, -limits.maxX, limits.maxX, 0),
    y: clamp(normalized.y, -limits.maxY, limits.maxY, 0),
  };
}

export function defaultClampedTransform(geometry: CompositionGeometry): Transform {
  return clampTransform(defaultTransform(), geometry);
}

export function fitTransform(transform: Transform, geometry: CompositionGeometry): Transform {
  return clampTransform({ ...transform, scale: 1, x: 0, y: 0 }, geometry);
}

export function coverTransform(transform: Transform, geometry: CompositionGeometry): Transform {
  const base = fitScale(geometry.subject, geometry.canvas);
  const ratio = coverScale(geometry.subject, geometry.canvas) / base;
  return clampTransform({ ...transform, scale: ratio, x: 0, y: 0 }, geometry);
}

export function centerTransform(transform: Transform, geometry: CompositionGeometry): Transform {
  return clampTransform({ ...transform, x: 0, y: 0 }, geometry);
}

export function resetTransform(geometry: CompositionGeometry): Transform {
  return clampTransform(defaultTransform(), geometry);
}

export function setTransformScale(
  transform: Transform,
  scale: number,
  geometry: CompositionGeometry,
): Transform {
  return clampTransform({ ...transform, scale }, geometry);
}

export function setTransformOffset(
  transform: Transform,
  x: number,
  y: number,
  geometry: CompositionGeometry,
): Transform {
  return clampTransform({ ...transform, x, y }, geometry);
}

export function rotateTransform(
  transform: Transform,
  rotation: number,
  geometry: CompositionGeometry,
): Transform {
  return clampTransform({ ...transform, rotation }, geometry);
}

export function toggleFlipX(transform: Transform, geometry: CompositionGeometry): Transform {
  return clampTransform({ ...transform, flipX: !transform.flipX }, geometry);
}

export function subjectPlacement(
  geometry: CompositionGeometry,
  transform: Transform,
): SubjectPlacement {
  const base = fitScale(geometry.subject, geometry.canvas) * transform.scale;
  return {
    centerX: geometry.canvas.width / 2 + transform.x * geometry.canvas.width,
    centerY: geometry.canvas.height / 2 + transform.y * geometry.canvas.height,
    width: geometry.subject.width * base,
    height: geometry.subject.height * base,
    rotation: transform.rotation,
    flipX: transform.flipX,
  };
}

/** Rectángulo de dibujo de una imagen de fondo con encaje cover/contain. */
export function backgroundDrawRect(source: Size, canvas: Size, fit: BackgroundFit): BackgroundRect {
  const safeWidth = Math.max(1, source.width);
  const safeHeight = Math.max(1, source.height);
  const ratio =
    fit === "cover"
      ? Math.max(canvas.width / safeWidth, canvas.height / safeHeight)
      : Math.min(canvas.width / safeWidth, canvas.height / safeHeight);
  const width = safeWidth * ratio;
  const height = safeHeight * ratio;
  return {
    x: (canvas.width - width) / 2,
    y: (canvas.height - height) / 2,
    width,
    height,
    scale: ratio,
  };
}

/** Puntos de inicio/fin del degradado lineal en coordenadas del lienzo. */
export function gradientEndpoints(
  canvas: Size,
  angle: number,
): { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } {
  const radians = (angle * Math.PI) / 180;
  // CSS: 0deg apunta hacia arriba; 90deg hacia la derecha.
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const half = (Math.abs(canvas.width * dx) + Math.abs(canvas.height * dy)) / 2;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  return {
    x0: cx - dx * half,
    y0: cy - dy * half,
    x1: cx + dx * half,
    y1: cy + dy * half,
  };
}
