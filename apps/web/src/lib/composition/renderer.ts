import { clampPosition, sortGradientStops } from "@/lib/composition/gradient";
import { defaultTransform, type Background, type Transform } from "@/lib/composition/model";
import {
  backgroundDrawRect,
  clampTransform,
  createGeometry,
  gradientEndpoints,
  subjectPlacement,
  type CompositionGeometry,
} from "@/lib/composition/transform";
import { normalizeHex } from "@/lib/composition/color";

export interface LayerImage {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
}

export interface RenderOptions {
  readonly width: number;
  readonly height: number;
  readonly background: Background;
  readonly backgroundImage?: LayerImage | null | undefined;
  readonly subject?: LayerImage | null | undefined;
  readonly geometry?: CompositionGeometry | undefined;
  readonly transform?: Transform | undefined;
  readonly fallbackColor?: string | undefined;
  /** Relleno sólido bajo la composición (p. ej. blanco al aplanar JPG). */
  readonly matte?: string | undefined;
}

const DEFAULT_FALLBACK = "#cfd8d3";

function fillSolid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
}

function applyMatte(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  matte: string | undefined,
): void {
  if (!matte) {
    return;
  }
  const color = normalizeHex(matte);
  if (color) {
    fillSolid(ctx, width, height, color);
  }
}

/** Dibuja solo la capa de fondo; el llamador limpia el canvas antes. */
export function drawBackgroundLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  background: Background,
  backgroundImage?: LayerImage | null,
  fallbackColor = DEFAULT_FALLBACK,
): void {
  switch (background.kind) {
    case "transparent":
      return;
    case "color":
      fillSolid(ctx, width, height, normalizeHex(background.value) ?? "#000000");
      return;
    case "gradient": {
      const endpoints = gradientEndpoints({ width, height }, background.angle);
      const gradient = ctx.createLinearGradient(
        endpoints.x0,
        endpoints.y0,
        endpoints.x1,
        endpoints.y1,
      );
      for (const stop of sortGradientStops(background.stops)) {
        gradient.addColorStop(
          clampPosition(stop.position) / 100,
          normalizeHex(stop.color) ?? "#000000",
        );
      }
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      return;
    }
    case "library":
    case "upload":
    case "ai": {
      // Relleno neutro debajo: en `contain` evita esquinas transparentes.
      fillSolid(ctx, width, height, fallbackColor);
      if (backgroundImage) {
        const rect = backgroundDrawRect(
          { width: backgroundImage.width, height: backgroundImage.height },
          { width, height },
          background.fit ?? "cover",
        );
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(backgroundImage.source, rect.x, rect.y, rect.width, rect.height);
        return;
      }
      if (background.kind === "ai") {
        // Fallback determinista mientras carga el PNG o si el asset ya no existe.
        const endpoints = gradientEndpoints({ width, height }, 135);
        const gradient = ctx.createLinearGradient(
          endpoints.x0,
          endpoints.y0,
          endpoints.x1,
          endpoints.y1,
        );
        gradient.addColorStop(0, "#dbe5d0");
        gradient.addColorStop(1, "#a3b18a");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
      }
      return;
    }
  }
}

function drawSubjectLayer(
  ctx: CanvasRenderingContext2D,
  subject: LayerImage,
  geometry: CompositionGeometry,
  transform: Transform,
): void {
  const safe = clampTransform(transform, geometry);
  const placement = subjectPlacement(geometry, safe);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(placement.centerX, placement.centerY);
  ctx.rotate((placement.rotation * Math.PI) / 180);
  if (placement.flipX) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(
    subject.source,
    -placement.width / 2,
    -placement.height / 2,
    placement.width,
    placement.height,
  );
  ctx.restore();
}

/**
 * Motor de composición por capas: fondo (o transparencia) y sujeto con alpha.
 * El checkerboard nunca se dibuja aquí; es una capa visual del preview.
 */
export function renderComposition(ctx: CanvasRenderingContext2D, options: RenderOptions): void {
  const { width, height } = options;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  applyMatte(ctx, width, height, options.matte);
  drawBackgroundLayer(
    ctx,
    width,
    height,
    options.background,
    options.backgroundImage,
    options.fallbackColor,
  );
  if (options.subject) {
    const geometry =
      options.geometry ??
      createGeometry({ width: options.subject.width, height: options.subject.height });
    drawSubjectLayer(ctx, options.subject, geometry, options.transform ?? defaultTransform());
  }
  ctx.restore();
}

const sourceIds = new WeakMap<object, number>();
let nextSourceId = 1;

function sourceIdentity(source: CanvasImageSource): number {
  if (typeof source !== "object" || source === null) {
    return 0;
  }
  const existing = sourceIds.get(source);
  if (existing !== undefined) {
    return existing;
  }
  const id = nextSourceId;
  nextSourceId += 1;
  sourceIds.set(source, id);
  return id;
}

function cacheKeyFor(options: RenderOptions): string {
  const image = options.backgroundImage;
  const imageKey = image
    ? `${sourceIdentity(image.source)}:${Math.round(image.width)}x${Math.round(image.height)}`
    : "none";
  return `${options.width}x${options.height}|${JSON.stringify(options.background)}|${imageKey}|${options.fallbackColor ?? DEFAULT_FALLBACK}|${options.matte ?? ""}`;
}

/**
 * Renderer con cache de la capa de fondo: mientras el fondo no cambie, solo se
 * redibuja el sujeto. `dispose()` libera el canvas auxiliar.
 */
export class CompositionRenderer {
  private readonly canvas: HTMLCanvasElement;
  private backgroundCanvas: HTMLCanvasElement | null = null;
  private cachedBackgroundKey: string | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  render(options: RenderOptions): boolean {
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = this.canvas.getContext("2d");
    } catch {
      return false;
    }
    if (!ctx) {
      return false;
    }

    const key = cacheKeyFor(options);
    const canCache =
      typeof document !== "undefined" && typeof document.createElement === "function";

    if (canCache) {
      if (!this.backgroundCanvas) {
        this.backgroundCanvas = document.createElement("canvas");
      }
      const backgroundCanvas = this.backgroundCanvas;
      if (backgroundCanvas.width !== options.width || backgroundCanvas.height !== options.height) {
        backgroundCanvas.width = options.width;
        backgroundCanvas.height = options.height;
        this.cachedBackgroundKey = null;
      }
      if (this.cachedBackgroundKey !== key) {
        let bgCtx: CanvasRenderingContext2D | null = null;
        try {
          bgCtx = backgroundCanvas.getContext("2d");
        } catch {
          bgCtx = null;
        }
        if (!bgCtx) {
          renderComposition(ctx, options);
          return true;
        }
        bgCtx.clearRect(0, 0, options.width, options.height);
        applyMatte(bgCtx, options.width, options.height, options.matte);
        drawBackgroundLayer(
          bgCtx,
          options.width,
          options.height,
          options.background,
          options.backgroundImage,
          options.fallbackColor,
        );
        this.cachedBackgroundKey = key;
      }

      ctx.save();
      ctx.clearRect(0, 0, options.width, options.height);
      ctx.drawImage(backgroundCanvas, 0, 0, options.width, options.height);
      this.drawSubject(ctx, options);
      ctx.restore();
      return true;
    }

    renderComposition(ctx, options);
    return true;
  }

  private drawSubject(ctx: CanvasRenderingContext2D, options: RenderOptions): void {
    if (!options.subject) {
      return;
    }
    const geometry =
      options.geometry ??
      createGeometry({ width: options.subject.width, height: options.subject.height });
    drawSubjectLayer(ctx, options.subject, geometry, options.transform ?? defaultTransform());
  }

  dispose(): void {
    if (this.backgroundCanvas) {
      this.backgroundCanvas.width = 0;
      this.backgroundCanvas.height = 0;
    }
    this.backgroundCanvas = null;
    this.cachedBackgroundKey = null;
  }
}
