"use client";

import { useState } from "react";
import { DemoPortrait } from "@/components/marketing/demo-portrait";
import { Badge } from "@/components/ui/badge";
import { backgroundCss, backgroundLabel } from "@/components/workspace/mock-flow";
import { cn } from "@/lib/cn";
import type { Background, MockImage } from "@/lib/state/machine";

export interface WorkspaceStageProps {
  readonly image?: MockImage | undefined;
  readonly background?: Background | undefined;
  readonly comparing?: boolean;
  readonly label?: string;
}

export function WorkspaceStage({
  image,
  background,
  comparing = false,
  label,
}: WorkspaceStageProps) {
  const [split, setSplit] = useState(50);
  const backdrop = backgroundCss(background ?? { kind: "transparent" });

  return (
    <div className="space-y-3">
      <div
        className={cn(
          "relative mx-auto aspect-[4/5] w-full max-w-[var(--stage-max)] overflow-hidden rounded-[var(--radius-lg)] border border-line",
          backdrop.className,
        )}
        style={backdrop.style}
      >
        {comparing ? (
          <>
            <div className="absolute inset-0">
              <DemoPortrait className="h-full w-full object-cover" />
            </div>
            <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
              <Subject />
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
              Después
            </span>
          </>
        ) : image ? (
          <Subject />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
            <p className="max-w-xs text-sm text-ink-secondary">
              Elige una imagen de demostración para ver la composición aquí.
            </p>
          </div>
        )}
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
          {label ?? (image ? `${image.name} · ${image.width} × ${image.height} px` : "Sin imagen")}
        </span>
        {background ? <Badge tone="neutral">{backgroundLabel(background)}</Badge> : null}
      </div>
    </div>
  );
}

function Subject() {
  return (
    <div className="flex h-full items-end justify-center pb-[12%]">
      <div className="relative h-[78%] w-[58%]">
        <div className="absolute top-[8%] left-1/2 size-[34%] -translate-x-1/2 rounded-full bg-[var(--color-text)]" />
        <div className="absolute bottom-0 left-1/2 h-[62%] w-full -translate-x-1/2 rounded-t-[48%] bg-[var(--color-text)]" />
      </div>
    </div>
  );
}
