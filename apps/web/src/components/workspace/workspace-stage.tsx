"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { backgroundLabel, checkerboardStyle } from "@/components/workspace/background-presentation";
import { useCompositionLayers, type CompositionLayers } from "@/hooks/use-composition-images";
import { cn } from "@/lib/cn";
import { formatDimensions, formatLabels } from "@/lib/image/format";
import {
  COMPOSITION_HEIGHT,
  COMPOSITION_WIDTH,
  defaultTransform,
  transparentBackground,
  type Background,
  type Transform,
} from "@/lib/composition/model";
import { CompositionRenderer } from "@/lib/composition/renderer";
import { createGeometry } from "@/lib/composition/transform";
import type { SourceImage } from "@/lib/state/machine";

const DEFAULT_TRANSFORM = defaultTransform();
const ZOOM_MIN = 50;
const ZOOM_MAX = 200;
const ZOOM_STEP = 10;

export interface WorkspaceStageProps {
  readonly image?: SourceImage | undefined;
  readonly background?: Background | undefined;
  readonly transform?: Transform | undefined;
  readonly comparing?: boolean;
  /** Marca el recorte como simulado mientras F08/F09 no alimenten la UI. */
  readonly simulated?: boolean;
  readonly label?: string;
  /** Object URL del fondo propio activo (nunca sale del navegador). */
  readonly uploadBackgroundUrl?: string | null;
  /** Object URL del PNG generado por IA activo (nunca sale del navegador). */
  readonly aiBackgroundUrl?: string | null;
  /** Capas ya resueltas por el workspace; si faltan, el stage las carga. */
  readonly layers?: CompositionLayers | undefined;
}

export function WorkspaceStage(props: WorkspaceStageProps) {
  if (props.layers) {
    return <WorkspaceStageView {...props} layers={props.layers} />;
  }
  return <WorkspaceStageWithLayers {...props} />;
}

function WorkspaceStageWithLayers(props: WorkspaceStageProps) {
  const layers = useCompositionLayers({
    image: props.image,
    background: props.background,
    uploadBackgroundUrl: props.uploadBackgroundUrl,
    aiBackgroundUrl: props.aiBackgroundUrl,
  });
  return <WorkspaceStageView {...props} layers={layers} />;
}

function WorkspaceStageView({
  image,
  background,
  transform,
  comparing = false,
  simulated = false,
  label,
  layers,
}: WorkspaceStageProps & { readonly layers: CompositionLayers }) {
  const [split, setSplit] = useState(50);
  const [zoom, setZoom] = useState(100);
  const [zoomImageId, setZoomImageId] = useState(image?.id);
  if (zoomImageId !== image?.id) {
    setZoomImageId(image?.id);
    setZoom(100);
  }
  const [transparentView, setTransparentView] = useState(false);
  const descriptionId = useId();
  const compareHelpId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const compareRef = useRef<HTMLInputElement>(null);
  const rendererRef = useRef<{
    readonly canvas: HTMLCanvasElement;
    readonly renderer: CompositionRenderer;
  } | null>(null);

  const compositionBackground = background ?? transparentBackground;
  const compositionTransform = transform ?? DEFAULT_TRANSFORM;
  const showComposition = Boolean(image && (comparing || background !== undefined));

  // La vista de transparencia es local: se reinicia al cambiar de imagen o
  // cuando el fondo real ya es transparente.
  const transparencyKey = `${image?.id ?? "none"}:${
    compositionBackground.kind === "transparent" ? "transparent" : "opaque"
  }`;
  const [trackedTransparencyKey, setTrackedTransparencyKey] = useState(transparencyKey);
  if (trackedTransparencyKey !== transparencyKey) {
    setTrackedTransparencyKey(transparencyKey);
    setTransparentView(false);
  }
  const canPreviewTransparency = showComposition && compositionBackground.kind !== "transparent";
  const transparencyActive = canPreviewTransparency && transparentView;
  const renderedBackground = transparencyActive ? transparentBackground : compositionBackground;

  const backgroundImage = layers.backgroundImage;
  const subjectLayer = layers.subject;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!showComposition || !canvas) {
      return;
    }
    let entry = rendererRef.current;
    if (!entry || entry.canvas !== canvas) {
      entry?.renderer.dispose();
      entry = { canvas, renderer: new CompositionRenderer(canvas) };
      rendererRef.current = entry;
    }
    entry.renderer.render({
      width: COMPOSITION_WIDTH,
      height: COMPOSITION_HEIGHT,
      background: renderedBackground,
      backgroundImage,
      subject: subjectLayer,
      geometry: image ? createGeometry({ width: image.width, height: image.height }) : undefined,
      transform: compositionTransform,
    });
  }, [
    showComposition,
    // El canvas se remonta al entrar y salir de la comparación: hay que
    // redibujar sobre el nuevo elemento aunque la composición no cambie.
    comparing,
    renderedBackground,
    compositionTransform,
    backgroundImage,
    subjectLayer,
    image,
  ]);

  useEffect(() => {
    if (comparing) {
      compareRef.current?.focus();
    }
  }, [comparing]);

  useEffect(() => {
    return () => {
      rendererRef.current?.renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  const canvasLabel = image
    ? transparencyActive
      ? `Vista de transparencia de ${image.name}: recorte sobre fondo transparente, escala ${Math.round(
          compositionTransform.scale * 100,
        )} %, rotación ${Math.round(compositionTransform.rotation)}°${
          compositionTransform.flipX ? ", volteado horizontalmente" : ""
        }`
      : `Composición de ${image.name}: fondo ${backgroundLabel(compositionBackground)}, escala ${Math.round(
          compositionTransform.scale * 100,
        )} %, rotación ${Math.round(compositionTransform.rotation)}°${
          compositionTransform.flipX ? ", volteado horizontalmente" : ""
        }`
    : "Composición vacía";
  const transformSummary = `escala ${Math.round(
    compositionTransform.scale * 100,
  )} %, posición horizontal ${Math.round(
    compositionTransform.x * 100,
  )} %, posición vertical ${Math.round(
    compositionTransform.y * 100,
  )} %, rotación ${Math.round(compositionTransform.rotation)}°${
    compositionTransform.flipX ? ", volteado horizontalmente" : ", sin volteo"
  }`;
  const description = image
    ? transparencyActive
      ? `Vista de transparencia del recorte de ${image.name} (${formatDimensions(
          image,
        )}). El fondo se oculta solo en esta vista; la composición no cambia. Encuadre: ${transformSummary}.`
      : `Vista previa de la composición en canvas con la imagen ${image.name} (${formatDimensions(
          image,
        )}). Fondo: ${backgroundLabel(compositionBackground)}. ${
          simulated ? "El recorte del sujeto es una máscara simulada. " : ""
        }${background?.kind === "ai" ? "Fondo generado por IA. " : ""}Encuadre: ${transformSummary}. Usa los controles de encuadre para ajustar escala, posición, rotación y volteo.`
    : "Elige, arrastra o pega una imagen para ver la composición aquí.";

  const clampedZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom));

  function updateSplit(value: number): void {
    setSplit(Math.max(0, Math.min(100, Math.round(value))));
  }

  return (
    <div className="space-y-3">
      {showComposition ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="secondary"
                aria-label="Reducir zoom"
                disabled={clampedZoom <= ZOOM_MIN}
                onClick={() => setZoom((value) => Math.max(ZOOM_MIN, value - ZOOM_STEP))}
              >
                <span aria-hidden="true">−</span>
              </Button>
              <Button
                size="icon"
                variant="secondary"
                aria-label="Aumentar zoom"
                disabled={clampedZoom >= ZOOM_MAX}
                onClick={() => setZoom((value) => Math.min(ZOOM_MAX, value + ZOOM_STEP))}
              >
                <span aria-hidden="true">+</span>
              </Button>
            </div>
            {canPreviewTransparency ? (
              <Button
                size="compact"
                variant={transparencyActive ? "primary" : "secondary"}
                aria-pressed={transparencyActive}
                onClick={() => setTransparentView((value) => !value)}
              >
                {transparencyActive ? "Ver fondo" : "Ver transparencia"}
              </Button>
            ) : null}
          </div>
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-xs font-medium text-ink-secondary sm:max-w-xs">
            <span className="whitespace-nowrap">Zoom</span>
            <input
              type="range"
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step={ZOOM_STEP}
              value={clampedZoom}
              aria-label="Zoom de la vista previa"
              aria-valuetext={`${clampedZoom} %`}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="h-11 min-w-0 flex-1 cursor-pointer accent-[var(--color-action)]"
            />
            <output className="w-11 text-right tabular-nums">{clampedZoom}%</output>
          </label>
        </div>
      ) : null}

      <div
        className={cn(
          "relative mx-auto aspect-[4/5] w-full max-w-[var(--stage-max)] overflow-hidden rounded-[var(--radius-lg)] border border-line",
        )}
        style={checkerboardStyle}
      >
        <div
          className="absolute inset-0 origin-center transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none"
          style={{ transform: `scale(${clampedZoom / 100})` }}
        >
          {image ? (
            showComposition ? (
              comparing ? (
                <>
                  <div
                    role="group"
                    aria-label={`Antes: imagen original ${image.name}`}
                    className="absolute inset-0"
                  >
                    <PreviewImage image={image} alt={`Imagen original: ${image.name}`} />
                  </div>
                  <div
                    role="group"
                    aria-label={
                      simulated
                        ? "Después: composición con recorte simulado"
                        : "Después: composición"
                    }
                    className="absolute inset-0"
                    style={{ clipPath: `inset(0 0 0 ${split}%)` }}
                  >
                    <CompositionCanvas
                      canvasRef={canvasRef}
                      label={canvasLabel}
                      descriptionId={descriptionId}
                      description={description}
                    />
                  </div>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-brand"
                    style={{ left: `${split}%` }}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-3 left-3 rounded-full bg-canvas/85 px-2 py-1 text-[11px] font-bold uppercase"
                  >
                    Antes
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute top-3 right-3 rounded-full bg-canvas/85 px-2 py-1 text-[11px] font-bold uppercase"
                  >
                    {simulated ? "Después (simulado)" : "Después"}
                  </span>
                </>
              ) : (
                <CompositionCanvas
                  canvasRef={canvasRef}
                  label={canvasLabel}
                  descriptionId={descriptionId}
                  description={description}
                />
              )
            ) : (
              <PreviewImage image={image} alt={`Vista previa de ${image.name}`} />
            )
          ) : (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
              <div className="max-w-xs">
                <p className="text-xs font-semibold tracking-[0.08em] text-link uppercase">
                  Aún no hay imagen
                </p>
                <p className="mt-1 text-sm text-ink-secondary">{description}</p>
              </div>
            </div>
          )}
        </div>

        {simulated && image && showComposition ? (
          <span className="absolute right-3 bottom-3 rounded-full bg-canvas/90 px-2 py-1 text-[11px] font-semibold text-ink-secondary">
            Recorte simulado
          </span>
        ) : null}
        {background?.kind === "ai" && showComposition ? (
          <span className="absolute bottom-3 left-3 rounded-full bg-canvas/90 px-2 py-1 text-[11px] font-semibold text-ink-secondary">
            Generado por IA
          </span>
        ) : null}
      </div>

      <p id={descriptionId} className="sr-only">
        {description}
      </p>

      {comparing ? (
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="compare-range" className="text-sm font-medium text-ink">
              Posición del tirador
            </label>
            <output
              htmlFor="compare-range"
              className="text-xs font-medium tabular-nums text-ink-secondary"
            >
              {split} %
            </output>
          </div>
          <input
            ref={compareRef}
            id="compare-range"
            type="range"
            min={0}
            max={100}
            step={1}
            value={split}
            aria-valuetext={`${split} %`}
            aria-describedby={compareHelpId}
            onChange={(event) => updateSplit(Number(event.target.value))}
            onKeyDown={(event) => {
              let next: number | null = null;
              switch (event.key) {
                case "ArrowLeft":
                case "ArrowDown":
                  next = split - 1;
                  break;
                case "ArrowRight":
                case "ArrowUp":
                  next = split + 1;
                  break;
                case "PageDown":
                  next = split - 10;
                  break;
                case "PageUp":
                  next = split + 10;
                  break;
                case "Home":
                  next = 0;
                  break;
                case "End":
                  next = 100;
                  break;
                default:
                  break;
              }
              if (next !== null) {
                event.preventDefault();
                updateSplit(next);
              }
            }}
            className="mt-2 h-11 w-full cursor-pointer accent-[var(--color-action)]"
          />
          <p id={compareHelpId} className="mt-1 text-xs text-ink-muted">
            Usa las flechas izquierda y derecha para mover el tirador; Inicio y Fin lo llevan a los
            extremos.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>
          {label ??
            (image
              ? `${image.name} · ${formatDimensions(image)} · ${formatLabels[image.type]}`
              : "Sin imagen")}
        </span>
        {background ? <Badge tone="neutral">{backgroundLabel(background)}</Badge> : null}
      </div>
    </div>
  );
}

function CompositionCanvas({
  canvasRef,
  label,
  descriptionId,
  description,
}: {
  readonly canvasRef: React.RefObject<HTMLCanvasElement | null>;
  readonly label: string;
  readonly descriptionId: string;
  readonly description: string;
}) {
  return (
    <canvas
      ref={canvasRef}
      width={COMPOSITION_WIDTH}
      height={COMPOSITION_HEIGHT}
      role="img"
      aria-label={label}
      aria-describedby={descriptionId}
      className="absolute inset-0 h-full w-full"
    >
      {label}. {description}
    </canvas>
  );
}

function PreviewImage({ image, alt }: { readonly image: SourceImage; readonly alt: string }) {
  return (
    // La preview es una object URL local; `next/image` no aporta nada aquí.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.previewUrl}
      alt={alt}
      className="absolute inset-0 h-full w-full object-contain"
      draggable={false}
    />
  );
}
