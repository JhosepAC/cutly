"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { backgroundCss, backgroundLabel } from "@/components/workspace/mock-flow";
import { formatDimensions, formatLabels } from "@/lib/image/format";
import { cn } from "@/lib/cn";
import type { Background, SourceImage } from "@/lib/state/machine";

export interface WorkspaceStageProps {
  readonly image?: SourceImage | undefined;
  readonly background?: Background | undefined;
  readonly comparing?: boolean;
  /** Marca el recorte/composición como simulado (F06). */
  readonly simulated?: boolean;
  readonly label?: string;
}

export function WorkspaceStage({
  image,
  background,
  comparing = false,
  simulated = false,
  label,
}: WorkspaceStageProps) {
  const [split, setSplit] = useState(50);
  const backdrop = backgroundCss(background ?? { kind: "transparent" });
  const checker = backgroundCss({ kind: "transparent" });

  return (
    <div className="space-y-3">
      <div
        className={cn(
          "relative mx-auto aspect-[4/5] w-full max-w-[var(--stage-max)] overflow-hidden rounded-[var(--radius-lg)] border border-line",
          comparing ? checker.className : backdrop.className,
        )}
        style={comparing ? checker.style : backdrop.style}
      >
        {image ? (
          comparing ? (
            <>
              <PreviewImage image={image} />
              <div
                className={cn("absolute inset-0", backdrop.className)}
                style={{ ...backdrop.style, clipPath: `inset(0 0 0 ${split}%)` }}
              >
                <PreviewImage image={image} />
              </div>
              <div
                aria-hidden="true"
                className="absolute inset-y-0 w-0.5 bg-brand"
                style={{ left: `${split}%` }}
              />
              <span className="absolute top-3 left-3 rounded-full bg-canvas/85 px-2 py-1 text-[11px] font-bold uppercase">
                Antes
              </span>
              <span className="absolute top-3 right-3 rounded-full bg-canvas/85 px-2 py-1 text-[11px] font-bold uppercase">
                Después (simulado)
              </span>
            </>
          ) : (
            <PreviewImage image={image} />
          )
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
            <p className="max-w-xs text-sm text-ink-secondary">
              Elige, arrastra o pega una imagen para ver la preview aquí.
            </p>
          </div>
        )}

        {simulated && image ? (
          <span className="absolute right-3 bottom-3 rounded-full bg-canvas/90 px-2 py-1 text-[11px] font-semibold text-ink-secondary">
            Recorte simulado
          </span>
        ) : null}
      </div>

      {comparing ? (
        <div>
          <label htmlFor="compare-range" className="text-sm font-medium text-ink">
            Posición del tirador
          </label>
          <input
            id="compare-range"
            type="range"
            min={0}
            max={100}
            step={1}
            value={split}
            aria-valuetext={`${split} %`}
            onChange={(event) => setSplit(Number(event.target.value))}
            className="mt-2 h-11 w-full cursor-pointer accent-[var(--color-action)]"
          />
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

function PreviewImage({ image }: { readonly image: SourceImage }) {
  return (
    // La preview es una object URL local; `next/image` no aporta nada aquí.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.previewUrl}
      alt={`Vista previa de ${image.name}`}
      className="absolute inset-0 h-full w-full object-contain"
      draggable={false}
    />
  );
}
