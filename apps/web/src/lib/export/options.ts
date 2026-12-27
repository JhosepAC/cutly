import { COMPOSITION_HEIGHT, COMPOSITION_WIDTH } from "@/lib/composition/model";

export type ExportFormat = "png" | "jpg" | "webp";
export type ExportSize = "original" | "2048" | "high";

export interface ExportDimensions {
  readonly width: number;
  readonly height: number;
}

export interface ExportFormatInfo {
  readonly id: ExportFormat;
  readonly label: string;
  readonly mime: string;
  readonly extension: string;
  readonly supportsAlpha: boolean;
  readonly supportsQuality: boolean;
  /** Copy corto de la tarjeta de formato. */
  readonly description: string;
  /** Nota de la tarjeta de formato. */
  readonly note: string;
}

export const EXPORT_MAX_EDGE = 4096;
export const EXPORT_MAX_PIXELS = 16_000_000;
export const EXPORT_QUALITY_MIN = 70;
export const EXPORT_QUALITY_MAX = 100;
export const EXPORT_QUALITY_DEFAULT = 90;
/** Fondo sólido con el que se aplanan los JPG (también si el fondo es transparente). */
export const EXPORT_MATTE = "#ffffff";

export const EXPORT_FORMATS: Record<ExportFormat, ExportFormatInfo> = {
  png: {
    id: "png",
    label: "PNG",
    mime: "image/png",
    extension: "png",
    supportsAlpha: true,
    supportsQuality: false,
    description: "Transparencia",
    note: "Recomendado",
  },
  jpg: {
    id: "jpg",
    label: "JPG",
    mime: "image/jpeg",
    extension: "jpg",
    supportsAlpha: false,
    supportsQuality: true,
    description: "Con fondo",
    note: "Más ligero",
  },
  webp: {
    id: "webp",
    label: "WebP",
    mime: "image/webp",
    extension: "webp",
    supportsAlpha: true,
    supportsQuality: true,
    description: "Transparencia opcional",
    note: "Experimental",
  },
};

export const EXPORT_FORMAT_ORDER: readonly ExportFormat[] = ["png", "jpg", "webp"];
export const EXPORT_SIZE_ORDER: readonly ExportSize[] = ["original", "2048", "high"];
export const EXPORT_SIZE_LABELS: Record<ExportSize, string> = {
  original: "Original",
  "2048": "2048 px",
  high: "Alta (16 MP)",
};

function positive(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

export function clampExportQuality(value: number): number {
  if (!Number.isFinite(value)) {
    return EXPORT_QUALITY_DEFAULT;
  }
  return Math.min(EXPORT_QUALITY_MAX, Math.max(EXPORT_QUALITY_MIN, Math.round(value)));
}

/** Calidad efectiva para el codificador; `null` en formatos sin pérdida. */
export function normalizeExportQuality(format: ExportFormat, value: number): number | null {
  return EXPORT_FORMATS[format].supportsQuality ? clampExportQuality(value) : null;
}

/**
 * Dimensiones reales de salida en relación 4:5, respetando el lado mayor y el
 * área máximos. Para «Alta (16 MP)» se parte de 16 MP y se recorta a 4096 px
 * de lado mayor si hace falta (la UI nunca promete 4096 px exactos).
 */
export function resolveExportDimensions(
  source: ExportDimensions,
  size: ExportSize,
  maxEdge: number = EXPORT_MAX_EDGE,
): ExportDimensions {
  const sourceWidth = positive(source.width);
  const sourceHeight = positive(source.height);
  const safeMaxEdge = Math.max(
    1,
    Math.min(
      EXPORT_MAX_EDGE,
      Number.isFinite(maxEdge) && maxEdge > 0 ? Math.floor(maxEdge) : EXPORT_MAX_EDGE,
    ),
  );
  const aspect = COMPOSITION_WIDTH / COMPOSITION_HEIGHT;

  let rawWidth: number;
  let rawHeight: number;
  if (size === "2048") {
    rawHeight = 2048;
    rawWidth = rawHeight * aspect;
  } else if (size === "high") {
    rawWidth = Math.sqrt(EXPORT_MAX_PIXELS * aspect);
    rawHeight = rawWidth / aspect;
  } else {
    const scale = Math.max(sourceWidth / COMPOSITION_WIDTH, sourceHeight / COMPOSITION_HEIGHT);
    rawWidth = COMPOSITION_WIDTH * scale;
    rawHeight = COMPOSITION_HEIGHT * scale;
  }

  let scale = 1;
  const rawEdge = Math.max(rawWidth, rawHeight);
  if (rawEdge > safeMaxEdge) {
    scale = Math.min(scale, safeMaxEdge / rawEdge);
  }
  const rawArea = rawWidth * rawHeight * scale * scale;
  if (rawArea > EXPORT_MAX_PIXELS) {
    scale *= Math.sqrt(EXPORT_MAX_PIXELS / rawArea);
  }

  let width = Math.min(safeMaxEdge, Math.max(1, Math.floor(rawWidth * scale)));
  let height = Math.min(safeMaxEdge, Math.max(1, Math.floor(rawHeight * scale)));
  while (width * height > EXPORT_MAX_PIXELS) {
    if (width >= height && width > 1) {
      width -= 1;
    } else if (height > 1) {
      height -= 1;
    } else {
      break;
    }
  }
  return { width, height };
}

/** Estimación determinista de peso (no es una promesa exacta del codificador). */
export function estimateExportBytes(
  width: number,
  height: number,
  format: ExportFormat,
  quality: number = EXPORT_QUALITY_DEFAULT,
): number {
  const pixels =
    Math.max(0, Math.floor(Number.isFinite(width) ? width : 0)) *
    Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  if (pixels <= 0) {
    return 0;
  }
  const qualityFactor = clampExportQuality(quality) / 90;
  switch (format) {
    case "png":
      return Math.max(1, Math.round(pixels * 0.55));
    case "jpg":
      return Math.max(1, Math.round(pixels * 0.12 * qualityFactor));
    case "webp":
      return Math.max(1, Math.round(pixels * 0.08 * qualityFactor));
  }
}

export interface ExportFilenameOptions {
  readonly now?: Date | undefined;
  readonly random?: (() => number) | undefined;
}

const TOKEN_MAX_LENGTH = 8;

export function sanitizeExportToken(value: string, maxLength = TOKEN_MAX_LENGTH): string {
  const safeMax = Math.max(1, Math.floor(maxLength));
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, safeMax);
  return cleaned.length > 0 ? cleaned : "000000";
}

/** Nombre seguro y descriptivo: `cutly-YYYYMMDD-HHmmss-<token>.<ext>` (UTC). */
export function buildExportFilename(
  format: ExportFormat,
  options: ExportFilenameOptions = {},
): string {
  const rawDate = options.now ?? new Date();
  const date = Number.isFinite(rawDate.getTime()) ? rawDate : new Date(0);
  const stamp = `${String(date.getUTCFullYear()).padStart(4, "0")}${String(
    date.getUTCMonth() + 1,
  ).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}-${String(
    date.getUTCHours(),
  ).padStart(2, "0")}${String(date.getUTCMinutes()).padStart(2, "0")}${String(
    date.getUTCSeconds(),
  ).padStart(2, "0")}`;
  const random = options.random ?? Math.random;
  const raw = random();
  const safeRandom = Number.isFinite(raw) ? Math.min(0.999_999_999, Math.max(0, raw)) : 0;
  const token = sanitizeExportToken(Math.floor(safeRandom * 0xff_ffff).toString(16));
  return `cutly-${stamp}-${token}.${EXPORT_FORMATS[format].extension}`;
}
