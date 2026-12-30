"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dropzone } from "@/components/ui/dropzone";
import { ImagePickerButton } from "@/components/ui/image-picker-button";
import { InlineError } from "@/components/ui/inline-error";
import { Spinner } from "@/components/ui/spinner";
import { StageList } from "@/components/ui/stage-list";
import {
  BackgroundEditor,
  type GeneratedBackgroundAsset,
  type UploadedBackgroundAsset,
  type UploadedBackgroundInput,
} from "@/components/workspace/background-editor";
import type { AppConfig } from "@/lib/config/schema";
import { EXPORT_FORMATS, type ExportResult } from "@/lib/export";
import {
  formatBytes,
  formatDimensions,
  formatLabels,
  formatMegabytes,
  formatMegapixels,
} from "@/lib/image/format";
import { invalidMessage } from "@/lib/image/messages";
import { processErrorCopy } from "@/lib/state/error-messages";
import type { SourceImage, WorkspaceEvent, WorkspaceState } from "@/lib/state/machine";

export interface WorkspacePanelProps {
  readonly state: WorkspaceState;
  readonly config: AppConfig;
  readonly dispatch: (event: WorkspaceEvent) => void;
  readonly notify: (message: string) => void;
  readonly onFile: (file: File) => void;
  /** Progreso de lectura 0–1 durante `validating`. */
  readonly uploadProgress?: number | null;
  readonly uploadedBackgrounds?: Readonly<Record<string, UploadedBackgroundAsset>>;
  readonly generatedBackgrounds?: Readonly<Record<string, GeneratedBackgroundAsset>>;
  readonly onUploadBackground?: (input: UploadedBackgroundInput) => void;
  readonly onGeneratedBackground?: (asset: GeneratedBackgroundAsset) => void;
  /** Abre el diálogo de exportación sin cambiar aún la máquina de estados. */
  readonly onOpenExport?: () => void;
  /** Cancela una exportación en curso (diálogo y panel comparten salida). */
  readonly onCancelExport?: () => void;
  /** Metadatos del último archivo descargado, si lo hay. */
  readonly lastExport?: ExportResult | null;
}

function useCountdown(retryAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (retryAt === null) {
      return;
    }
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [retryAt]);

  return retryAt === null ? 0 : Math.max(0, Math.ceil((retryAt - now) / 1000));
}

export function WorkspacePanel({
  state,
  config,
  dispatch,
  notify,
  onFile,
  uploadProgress = null,
  uploadedBackgrounds = {},
  generatedBackgrounds = {},
  onUploadBackground,
  onGeneratedBackground,
  onOpenExport,
  onCancelExport,
  lastExport = null,
}: WorkspacePanelProps) {
  const openExport = onOpenExport ?? (() => dispatch({ type: "open_export" }));
  const cancelExport = onCancelExport ?? (() => dispatch({ type: "export_cancelled" }));
  const countdown = useCountdown(state.status === "rateLimited" ? state.retryAt : null);
  const limits = config.limits;
  const meta = `JPG, PNG o WebP · ${formatMegabytes(limits.maxSourceBytes)} MB · hasta ${formatMegapixels(
    limits.maxInputPixels,
  )} · mínimo ${limits.minWidth} × ${limits.minHeight} px`;

  return (
    <aside
      aria-label="Panel del editor"
      className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 sm:p-6"
    >
      {renderPanel()}
    </aside>
  );

  function renderPanel() {
    switch (state.status) {
      case "idle":
        return (
          <PanelBody eyebrow="Paso 01 de 02" title="Empieza con una imagen">
            <p className="text-sm text-ink-secondary">
              La carga, la validación y la preview ocurren en tu navegador. La composición y la
              exportación también son locales; el recorte del sujeto usa una máscara simulada.
            </p>
            <div className="mt-4">
              <Dropzone
                title="Arrastra una imagen aquí"
                hint="o elige un archivo · también puedes pegar con Ctrl+V"
                meta={meta}
                onFile={onFile}
              />
            </div>
            <p className="mt-4 text-xs text-ink-muted">
              Sin SVG, GIF animado ni HEIC. El original no se sube en esta fase.
            </p>
          </PanelBody>
        );

      case "validating":
        return (
          <PanelBody eyebrow="Comprobando" title="Validando el archivo">
            <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-subtle p-4">
              <Spinner />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{state.file.name}</p>
                <p className="text-xs text-ink-muted">
                  {formatBytes(state.file.bytes)} · leyendo y comprobando formato, peso, dimensiones
                  y orientación
                </p>
              </div>
            </div>
            {typeof uploadProgress === "number" ? (
              <div className="mt-4">
                <div className="flex items-center justify-between text-sm text-ink-secondary">
                  <span>Lectura</span>
                  <span>{Math.round(Math.min(1, Math.max(0, uploadProgress)) * 100)} %</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Progreso de lectura"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.min(1, Math.max(0, uploadProgress)) * 100)}
                  className="mt-2 h-2 overflow-hidden rounded-full bg-subtle"
                >
                  <div
                    className="h-full rounded-full bg-brand transition-[width]"
                    style={{ width: `${Math.min(1, Math.max(0, uploadProgress)) * 100}%` }}
                  />
                </div>
              </div>
            ) : null}
            <Button
              className="mt-4"
              variant="secondary"
              block
              onClick={() => dispatch({ type: "reset" })}
            >
              Cancelar
            </Button>
          </PanelBody>
        );

      case "invalid": {
        const message = invalidMessage(state.reason, limits);
        return (
          <PanelBody eyebrow="Archivo no válido" title="Elige otra imagen">
            <p className="mb-3 truncate text-sm text-ink-secondary">
              {state.file.name} · {formatBytes(state.file.bytes)}
            </p>
            <InlineError
              title={message.title}
              actionLabel="Elegir otra"
              onAction={() => dispatch({ type: "reset" })}
            >
              {message.body}
            </InlineError>
            <div className="mt-4">
              <Dropzone
                title="Prueba con otra imagen"
                hint="arrastra, elige o pega un archivo compatible"
                meta={meta}
                onFile={onFile}
              />
            </div>
          </PanelBody>
        );
      }

      case "ready":
        return (
          <PanelBody eyebrow="Paso 01 de 02" title="Tu imagen está lista">
            <p className="text-sm text-ink-secondary">
              Revisa la preview y quita el fondo. Después podrás elegir color, degradado o una
              imagen.
            </p>
            <FileCard image={state.image} />
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "start_processing" })}>
                Quitar fondo
              </Button>
              <ImagePickerButton block onFile={onFile}>
                Reemplazar imagen
              </ImagePickerButton>
              <Button block variant="ghost" onClick={() => dispatch({ type: "reset" })}>
                Empezar de nuevo
              </Button>
            </div>
            <p className="mt-4 text-xs text-ink-muted">
              Se procesa en memoria. El archivo original no se modifica.
            </p>
          </PanelBody>
        );

      case "processing":
        return (
          <PanelBody eyebrow="Paso 01 de 02" title="Quitando el fondo (simulado)">
            <p className="text-sm text-ink-secondary">
              Trabajamos sobre la copia normalizada. El recorte del sujeto sigue siendo una máscara
              simulada; el avance se muestra por etapas, sin porcentajes.
            </p>
            <StageList current={state.stage} className="mt-5" />
            {state.longRunning ? (
              <p className="mt-4 rounded-[var(--radius-md)] bg-warning-bg p-3 text-sm text-warning">
                Está tardando un poco más de lo habitual. Seguimos trabajando; puedes esperar o
                cancelar.
              </p>
            ) : null}
            <Button
              className="mt-5"
              variant="secondary"
              block
              onClick={() => {
                dispatch({ type: "processing_cancelled" });
                notify("Procesamiento cancelado. Tu imagen sigue aquí.");
              }}
            >
              Cancelar y conservar la imagen
            </Button>
          </PanelBody>
        );

      case "result":
        return (
          <PanelBody eyebrow="Paso 02 de 02" title="Resultado simulado">
            <p className="text-sm text-ink-secondary">
              La carga y la normalización son reales; el recorte del sujeto usa una máscara
              simulada. Ya puedes editar el fondo y el encuadre en canvas.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-ink-secondary">
              <li className="flex gap-2">
                <span aria-hidden="true" className="text-success">
                  ✓
                </span>{" "}
                Imagen validada y normalizada
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="text-success">
                  ✓
                </span>{" "}
                {formatDimensions(state.image)} · copia de inferencia preparada
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="text-success">
                  ✓
                </span>{" "}
                Orientación EXIF corregida
              </li>
            </ul>
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "edit" })}>
                Editar fondo
              </Button>
              <Button block variant="secondary" onClick={() => dispatch({ type: "compare" })}>
                Comparar antes / después
              </Button>
              <Button block variant="ghost" onClick={() => openExport()}>
                Descargar PNG
              </Button>
            </div>
          </PanelBody>
        );

      case "editing":
        return (
          <PanelBody eyebrow="Fondo" title="Editando el fondo (simulado)">
            <p className="text-sm text-ink-secondary">
              Color, degradado, biblioteca o tu propia imagen. El recorte del sujeto es una máscara
              simulada; la composición en canvas es inmediata y local.
            </p>
            <div className="mt-4">
              <BackgroundEditor
                image={state.image}
                background={state.background}
                transform={state.transform}
                history={state.history}
                limits={limits}
                aiEnabled={config.features.aiBackgrounds}
                uploadedBackgrounds={uploadedBackgrounds}
                generatedBackgrounds={generatedBackgrounds}
                dispatch={dispatch}
                notify={notify}
                onUploadBackground={onUploadBackground ?? (() => undefined)}
                onGeneratedBackground={onGeneratedBackground ?? (() => undefined)}
              />
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => openExport()}>
                Descargar PNG
              </Button>
              <Button block variant="secondary" onClick={() => dispatch({ type: "compare" })}>
                Comparar antes / después
              </Button>
              <Button block variant="ghost" onClick={() => dispatch({ type: "request_new_image" })}>
                Nueva imagen
              </Button>
            </div>
          </PanelBody>
        );

      case "comparing":
        return (
          <PanelBody eyebrow="Comparación" title="Antes / Después (simulado)">
            <p className="text-sm text-ink-secondary">
              Arrastra el tirador o usa las flechas del teclado. El «después» todavía no es un
              recorte real; la comparación no altera la composición.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "back_to_edit" })}>
                Volver al editor
              </Button>
              <Button block variant="secondary" onClick={() => openExport()}>
                Descargar PNG
              </Button>
            </div>
          </PanelBody>
        );

      case "exporting":
        return (
          <PanelBody eyebrow="Exportar" title="Descargar imagen">
            <p className="text-sm text-ink-secondary">
              Preparando la descarga… Componiendo la imagen en tu navegador. No se sube nada.
            </p>
            <div className="mt-5">
              <div className="flex items-center justify-between text-sm text-ink-secondary">
                <span>Progreso de exportación</span>
                <span>{state.progress} %</span>
              </div>
              <div
                role="progressbar"
                aria-label="Progreso de exportación"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={state.progress}
                className="mt-2 h-2 overflow-hidden rounded-full bg-subtle"
              >
                <div
                  className="h-full rounded-full bg-brand transition-[width]"
                  style={{ width: `${state.progress}%` }}
                />
              </div>
            </div>
            <Button className="mt-5" variant="secondary" block onClick={() => cancelExport()}>
              Cancelar
            </Button>
          </PanelBody>
        );

      case "exported":
        return (
          <PanelBody eyebrow="Descargado" title="Descargado">
            <p className="text-sm text-ink-secondary">
              El archivo está en tu dispositivo. El editor sigue disponible por si quieres ajustar
              algo más.
            </p>
            {lastExport ? (
              <div className="mt-4 rounded-[var(--radius-md)] border border-line bg-subtle p-3 text-xs text-ink-secondary">
                <p className="truncate font-semibold text-ink">{lastExport.filename}</p>
                <p className="mt-1">
                  {formatDimensions(lastExport)} · {formatBytes(lastExport.bytes)} ·{" "}
                  {EXPORT_FORMATS[lastExport.format].label}
                </p>
                {lastExport.reduced ? (
                  <p className="mt-1 text-warning">
                    Se redujo el tamaño a {lastExport.width} × {lastExport.height} px por los
                    límites del navegador.
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="mt-5 flex flex-col gap-2">
              <Button
                block
                onClick={() => {
                  openExport();
                }}
              >
                Descargar otra vez
              </Button>
              <Button
                block
                variant="secondary"
                onClick={() => dispatch({ type: "request_new_image" })}
              >
                Crear otra imagen
              </Button>
              <Button block variant="ghost" onClick={() => dispatch({ type: "edit" })}>
                Seguir editando
              </Button>
            </div>
          </PanelBody>
        );

      case "error": {
        const copy = processErrorCopy(state.error);
        return (
          <PanelBody eyebrow="Error de procesamiento" title="El recorte no terminó">
            <InlineError
              title={copy.title}
              actionLabel={copy.actionLabel}
              onAction={() => dispatch({ type: "retry" })}
            >
              {copy.body}
            </InlineError>
            <Button
              className="mt-3"
              variant="secondary"
              block
              onClick={() => dispatch({ type: "reset" })}
            >
              Cambiar imagen
            </Button>
            <details className="mt-4 text-xs text-ink-muted">
              <summary className="min-h-11 cursor-pointer content-center">
                Detalles técnicos
              </summary>
              <p className="mt-1">
                {copy.technical} Código: <code>{state.error.code}</code>. Referencia:{" "}
                <code>{state.error.requestId}</code>
              </p>
            </details>
          </PanelBody>
        );
      }

      case "rateLimited":
        return (
          <PanelBody eyebrow="Límite temporal" title="Espera un momento">
            <p className="text-sm text-ink-secondary">
              Se alcanzó el límite temporal de recortes. Para cuidar el servicio, espera antes de
              reintentar.
            </p>
            <p className="mt-4 rounded-[var(--radius-md)] bg-warning-bg p-3 text-sm font-medium text-warning">
              {countdown > 0
                ? `Podrás reintentar en ${formatClock(countdown)}`
                : "Ya puedes reintentar."}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <Button block disabled={countdown > 0} onClick={() => dispatch({ type: "retry" })}>
                {countdown > 0 ? `Reintentar en ${formatClock(countdown)}` : "Reintentar"}
              </Button>
              <Button block variant="secondary" onClick={() => dispatch({ type: "reset" })}>
                Cambiar imagen
              </Button>
            </div>
          </PanelBody>
        );

      case "offline":
        return (
          <PanelBody eyebrow="Sin conexión" title="Sigues dentro">
            <p className="text-sm text-ink-secondary">
              Puedes seguir editando y exportar el resultado que ya tienes. La simulación de red no
              borra la imagen.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "go_online" })}>
                Reintentar conexión
              </Button>
              <Button block variant="secondary" onClick={() => dispatch({ type: "reset" })}>
                Volver al inicio
              </Button>
            </div>
          </PanelBody>
        );

      case "unsaved":
        return (
          <PanelBody eyebrow="Cambios sin descargar" title="¿Salir sin descargar?">
            <p className="text-sm text-ink-secondary">
              Has ajustado el fondo o el encuadre. Si sales ahora, perderás esos cambios.
            </p>
          </PanelBody>
        );
    }
  }
}

function PanelBody({
  eyebrow,
  title,
  children,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-[0.08em] text-link uppercase">{eyebrow}</p>
      <h2
        tabIndex={-1}
        data-panel-heading=""
        className="mt-1 text-[length:var(--text-h3)] leading-[var(--text-h3-line)] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
      >
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function FileCard({ image }: { readonly image: SourceImage }) {
  return (
    <div className="mt-4 flex items-center gap-3 rounded-[var(--radius-md)] border border-line bg-subtle p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.previewUrl}
        alt=""
        className="size-12 shrink-0 rounded-[var(--radius-sm)] border border-line object-cover"
      />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink">{image.name}</p>
        <p className="text-xs text-ink-muted">
          {formatDimensions(image)} · {formatLabels[image.type]} · {formatBytes(image.bytes)}
        </p>
      </div>
    </div>
  );
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
