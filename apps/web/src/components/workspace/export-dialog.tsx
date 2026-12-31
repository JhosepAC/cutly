"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  clampExportQuality,
  estimateExportBytes,
  EXPORT_FORMATS,
  EXPORT_FORMAT_ORDER,
  EXPORT_QUALITY_MAX,
  EXPORT_QUALITY_MIN,
  EXPORT_SIZE_LABELS,
  EXPORT_SIZE_ORDER,
  normalizeExportQuality,
  resolveExportDimensions,
  type ExportDimensions,
  type ExportErrorCopy,
  type ExportFormat,
  type ExportSize,
} from "@/lib/export";
import { formatBytes, formatDimensions } from "@/lib/image/format";

export interface ExportDialogProps {
  readonly open: boolean;
  readonly exporting: boolean;
  readonly progress: number;
  readonly format: ExportFormat;
  readonly size: ExportSize;
  readonly quality: number;
  readonly source: ExportDimensions;
  readonly maxEdge?: number | undefined;
  readonly error: ExportErrorCopy | null;
  readonly onFormatChange: (format: ExportFormat) => void;
  readonly onSizeChange: (size: ExportSize) => void;
  readonly onQualityChange: (quality: number) => void;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
  readonly onRetry: () => void;
  readonly onUse2048: () => void;
}

/**
 * Diálogo de exportación (F12): formato, tamaño, calidad y resumen antes de
 * componer y descargar en local. Mientras exporta muestra progreso real; si
 * falla conserva el formulario para reintentar o reducir el tamaño.
 */
export function ExportDialog({
  open,
  exporting,
  progress,
  format,
  size,
  quality,
  source,
  maxEdge,
  error,
  onFormatChange,
  onSizeChange,
  onQualityChange,
  onClose,
  onConfirm,
  onRetry,
  onUse2048,
}: ExportDialogProps) {
  const formatInfo = EXPORT_FORMATS[format];
  const qualityValue = clampExportQuality(quality);
  const effectiveQuality = normalizeExportQuality(format, qualityValue);
  const dimensions = resolveExportDimensions(source, size, maxEdge);
  const estimatedBytes = estimateExportBytes(
    dimensions.width,
    dimensions.height,
    format,
    effectiveQuality ?? qualityValue,
  );
  const transparencyLabel =
    format === "jpg"
      ? "No (fondo aplanado)"
      : format === "webp"
        ? "Sí (WebP)"
        : "Sí (transparencia)";
  const normalizedProgress = Math.min(100, Math.max(0, Math.round(progress)));
  const progressHeadingRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const wasExporting = useRef(false);
  const hadError = useRef(false);

  // Al empezar a exportar desaparece el botón Descargar: el foco pasa al
  // encabezado de progreso para no perderse en el body.
  useEffect(() => {
    if (!open) {
      wasExporting.current = false;
      return;
    }
    if (exporting && !wasExporting.current) {
      progressHeadingRef.current?.focus();
    }
    wasExporting.current = exporting;
  }, [open, exporting]);

  // Los errores de exportación se enfocan para que el lector los anuncie y el
  // teclado quede dentro de las acciones de recuperación.
  useEffect(() => {
    if (!open) {
      hadError.current = false;
      return;
    }
    if (!exporting && error && !hadError.current) {
      alertRef.current?.focus();
    }
    hadError.current = Boolean(error);
  }, [open, exporting, error]);

  return (
    <Dialog
      open={open}
      title="Descargar imagen"
      onClose={onClose}
      className="max-w-lg"
      footer={
        exporting ? (
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
        ) : (
          <>
            <Button onClick={onConfirm}>Descargar</Button>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
          </>
        )
      }
    >
      <p className="text-xs font-semibold tracking-[0.08em] text-link uppercase">Exportar</p>

      {exporting ? (
        <div className="mt-4 text-center">
          <Spinner size="lg" className="text-brand" />
          <h3
            ref={progressHeadingRef}
            tabIndex={-1}
            className="mt-3 text-base font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
          >
            Preparando la descarga…
          </h3>
          <p className="mt-1">Componiendo la imagen en tu navegador. No se sube nada.</p>
          <div className="mt-4 text-left">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span>Progreso de exportación</span>
              <span>{normalizedProgress} %</span>
            </div>
            <div
              role="progressbar"
              aria-label="Progreso de exportación"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={normalizedProgress}
              className="mt-2 h-2 overflow-hidden rounded-full bg-subtle"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width]"
                style={{ width: `${normalizedProgress}%` }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {error ? (
            <div
              ref={alertRef}
              role="alert"
              tabIndex={-1}
              className="rounded-[var(--radius-md)] border border-danger bg-danger-bg p-4 text-sm text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-danger)]"
            >
              <p className="font-semibold">{error.title}</p>
              <p className="mt-1 text-ink-secondary">{error.body}</p>
              {error.canRetry || (error.canReduce && size !== "2048") ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {error.canRetry ? (
                    <Button size="compact" onClick={onRetry}>
                      Reintentar
                    </Button>
                  ) : null}
                  {error.canReduce && size !== "2048" ? (
                    <Button size="compact" variant="secondary" onClick={onUse2048}>
                      Usar 2048 px
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <fieldset className="min-w-0 border-0 p-0">
            <legend className="text-xs font-semibold tracking-[0.08em] text-ink-secondary uppercase">
              Formato
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {EXPORT_FORMAT_ORDER.map((id) => {
                const info = EXPORT_FORMATS[id];
                return (
                  <label key={id} className="relative block cursor-pointer">
                    <input
                      type="radio"
                      name="export-format"
                      value={id}
                      checked={format === id}
                      onChange={() => onFormatChange(id)}
                      className="peer sr-only"
                    />
                    <span className="flex h-full flex-col gap-0.5 rounded-[var(--radius-md)] border border-line-strong bg-panel p-3 text-ink transition-colors peer-checked:border-brand peer-checked:bg-subtle peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--color-focus)]">
                      <strong className="text-sm font-semibold">{info.label}</strong>
                      <span className="text-xs text-ink-secondary">{info.description}</span>
                      <span className="text-[11px] font-medium text-ink-muted">{info.note}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="min-w-0 border-0 p-0">
            <legend className="text-xs font-semibold tracking-[0.08em] text-ink-secondary uppercase">
              Tamaño
            </legend>
            <div role="group" aria-label="Tamaño de salida" className="mt-2 grid grid-cols-3 gap-2">
              {EXPORT_SIZE_ORDER.map((id) => (
                <label key={id} className="relative block cursor-pointer">
                  <input
                    type="radio"
                    name="export-size"
                    value={id}
                    checked={size === id}
                    onChange={() => onSizeChange(id)}
                    className="peer sr-only"
                  />
                  <span className="flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-line-strong bg-panel px-2 py-2 text-center text-xs font-medium text-ink transition-colors peer-checked:border-brand peer-checked:bg-subtle peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--color-focus)]">
                    {EXPORT_SIZE_LABELS[id]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {formatInfo.supportsQuality ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="export-quality"
                  className="text-xs font-semibold tracking-[0.08em] text-ink-secondary uppercase"
                >
                  Calidad
                </label>
                <output
                  htmlFor="export-quality"
                  className="text-sm font-semibold text-ink tabular-nums"
                >
                  {qualityValue}%
                </output>
              </div>
              <input
                id="export-quality"
                type="range"
                min={EXPORT_QUALITY_MIN}
                max={EXPORT_QUALITY_MAX}
                step={1}
                value={qualityValue}
                aria-valuetext={`${qualityValue} %`}
                onChange={(event) => onQualityChange(Number(event.target.value))}
                className="mt-1 h-11 w-full cursor-pointer accent-[var(--color-action)]"
              />
            </div>
          ) : null}

          <dl className="grid grid-cols-1 gap-2 rounded-[var(--radius-md)] border border-line bg-subtle p-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-ink-muted">Dimensiones</dt>
              <dd className="mt-0.5 font-semibold text-ink">{formatDimensions(dimensions)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Peso estimado</dt>
              <dd className="mt-0.5 font-semibold text-ink">~{formatBytes(estimatedBytes)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Transparencia</dt>
              <dd className="mt-0.5 font-semibold text-ink">{transparencyLabel}</dd>
            </div>
          </dl>

          <p className="text-xs text-ink-muted">
            Se eliminan los metadatos del original. El nombre del archivo se genera de forma segura.
          </p>
        </div>
      )}
    </Dialog>
  );
}
