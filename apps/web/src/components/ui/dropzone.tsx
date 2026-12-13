"use client";

import type { KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

export interface DropzoneProps {
  readonly title: string;
  readonly hint: string;
  readonly meta: string;
  readonly onActivate: () => void;
  readonly disabled?: boolean;
  readonly className?: string;
}

/**
 * Punto de entrada único de la imagen. En F05 no lee archivos reales: activa el
 * flujo mock. En F06 se conectará al validador y al input de archivo.
 */
export function Dropzone({ title, hint, meta, onActivate, disabled, className }: DropzoneProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate();
    }
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) {
          onActivate();
        }
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        "group flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] border-2 border-dashed border-line-strong bg-panel p-6 text-center transition-colors hover:border-link hover:bg-subtle",
        disabled && "cursor-not-allowed opacity-60",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-11 items-center justify-center rounded-full border border-line bg-subtle text-lg font-semibold text-link"
      >
        ↑
      </span>
      <span className="text-base font-semibold text-ink">{title}</span>
      <span className="text-sm text-ink-secondary">{hint}</span>
      <span className="text-xs text-ink-muted">{meta}</span>
    </div>
  );
}
