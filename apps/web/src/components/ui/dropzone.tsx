"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";

export interface DropzoneProps {
  readonly title: string;
  readonly hint: string;
  readonly meta: string;
  readonly onFile: (file: File) => void;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  /** Progreso de lectura 0–1; si falta, se muestra un indicador indeterminado. */
  readonly progress?: number | undefined;
  readonly className?: string;
}

const accept = "image/jpeg,image/png,image/webp";

/**
 * Punto de entrada único de la imagen: selector, arrastre y foco de teclado.
 * El pegado se conecta con `useImagePaste` para que funcione en todo el
 * workspace y no solo cuando este componente tiene el foco.
 */
export function Dropzone({
  title,
  hint,
  meta,
  onFile,
  disabled = false,
  busy = false,
  progress,
  className,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const metaId = useId();
  const interactive = !disabled && !busy;

  function openPicker(): void {
    if (interactive) {
      inputRef.current?.click();
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>): void {
    if (!interactive) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    if (!interactive) {
      return;
    }
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) {
      onFile(file);
    }
  }

  return (
    <div
      className={cn(
        "rounded-[var(--radius-lg)] border-2 border-dashed p-4 transition-colors duration-[var(--duration-fast)]",
        dragging ? "border-link bg-subtle" : "border-line-strong bg-panel",
        !interactive && "opacity-70",
        className,
      )}
      onDragEnter={handleDragOver}
      onDragOver={handleDragOver}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <button
        type="button"
        onClick={openPicker}
        disabled={!interactive}
        aria-describedby={metaId}
        aria-busy={busy || undefined}
        className="flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] px-3 py-6 text-center transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] disabled:cursor-not-allowed"
      >
        <span aria-hidden="true" className="text-2xl text-link">
          {busy ? <Spinner size="lg" /> : "⇪"}
        </span>
        <span className="text-base font-semibold text-ink">{title}</span>
        <span className="text-sm text-ink-secondary">{hint}</span>
        <span id={metaId} className="text-xs text-ink-muted">
          {meta}
        </span>
      </button>

      {busy ? (
        <div className="mt-1 px-2 pb-1">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>Preparando la imagen…</span>
            {typeof progress === "number" ? (
              <span>{Math.round(Math.min(1, Math.max(0, progress)) * 100)} %</span>
            ) : null}
          </div>
          <div
            role="progressbar"
            aria-label="Progreso de lectura"
            aria-valuemin={0}
            aria-valuemax={100}
            {...(typeof progress === "number"
              ? { "aria-valuenow": Math.round(Math.min(1, Math.max(0, progress)) * 100) }
              : {})}
            className="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle"
          >
            <div
              className={cn(
                "h-full rounded-full bg-brand transition-[width]",
                typeof progress === "number"
                  ? ""
                  : "w-1/3 animate-pulse motion-reduce:animate-none",
              )}
              style={
                typeof progress === "number"
                  ? { width: `${Math.min(1, Math.max(0, progress)) * 100}%` }
                  : undefined
              }
            />
          </div>
        </div>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        tabIndex={-1}
        disabled={!interactive}
        aria-label="Elegir archivo de imagen"
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) {
            onFile(file);
          }
        }}
      />
    </div>
  );
}
