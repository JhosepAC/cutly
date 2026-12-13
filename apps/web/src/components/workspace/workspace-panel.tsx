"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InlineError } from "@/components/ui/inline-error";
import { Spinner } from "@/components/ui/spinner";
import { StageList } from "@/components/ui/stage-list";
import {
  colorBackgrounds,
  formatBytes,
  formatDimensions,
  gradientBackgrounds,
  invalidImage,
  largeImage,
  libraryBackgrounds,
  sampleImage,
} from "@/components/workspace/mock-flow";
import type { AppConfig } from "@/lib/config/schema";
import type {
  Background,
  InvalidReason,
  MockImage,
  WorkspaceEvent,
  WorkspaceState,
} from "@/lib/state/machine";

export interface WorkspacePanelProps {
  readonly state: WorkspaceState;
  readonly config: AppConfig;
  readonly dispatch: (event: WorkspaceEvent) => void;
  readonly notify: (message: string) => void;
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

const invalidCopy: Record<InvalidReason, { title: string; body: string }> = {
  format: {
    title: "No podemos leer este archivo.",
    body: "Prueba con JPG, PNG o WebP. Si el archivo está dañado, usa otra copia.",
  },
  size: {
    title: "Esta imagen supera los 15 MB.",
    body: "Prueba con una versión más liviana. También puedes reducirla antes de subirla.",
  },
  damaged: {
    title: "No pudimos abrir la imagen.",
    body: "Comprueba que el archivo no esté dañado y que sea JPG, PNG o WebP.",
  },
};

export function WorkspacePanel({ state, config, dispatch, notify }: WorkspacePanelProps) {
  const countdown = useCountdown(state.status === "rateLimited" ? state.retryAt : null);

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
              Esta demo usa una imagen de ejemplo. No se sube ningún archivo real: los estados de
              carga, proceso y resultado son mocks explícitos.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "select_file", image: sampleImage })}>
                Usar imagen de ejemplo
              </Button>
              <Button
                block
                variant="secondary"
                onClick={() => dispatch({ type: "select_file", image: invalidImage })}
              >
                Probar archivo inválido
              </Button>
              <Button
                block
                variant="ghost"
                onClick={() => dispatch({ type: "select_file", image: largeImage })}
              >
                Probar archivo de 18 MB
              </Button>
            </div>
            <p className="mt-4 text-xs text-ink-muted">
              La validación real de archivos llega en F06. Aquí solo se simulan las transiciones.
            </p>
          </PanelBody>
        );

      case "validating":
        return (
          <PanelBody eyebrow="Comprobando" title="Validando el archivo">
            <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-subtle p-4">
              <Spinner />
              <p className="text-sm text-ink-secondary">
                Formato, peso, dimensiones y orientación. No se sube nada todavía.
              </p>
            </div>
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

      case "invalid":
        return (
          <PanelBody eyebrow="Archivo no válido" title="Elige otra imagen">
            <InlineError
              title={invalidCopy[state.reason].title}
              actionLabel="Elegir otro"
              onAction={() => dispatch({ type: "reset" })}
            >
              {invalidCopy[state.reason].body}
            </InlineError>
            <Button
              className="mt-3"
              variant="secondary"
              block
              onClick={() => dispatch({ type: "select_file", image: sampleImage })}
            >
              Probar imagen válida
            </Button>
          </PanelBody>
        );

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
              <Button block variant="secondary" onClick={() => dispatch({ type: "reset" })}>
                Elegir otra imagen
              </Button>
            </div>
            <p className="mt-4 text-xs text-ink-muted">Se procesa en memoria. No se almacena.</p>
          </PanelBody>
        );

      case "processing":
        return (
          <PanelBody eyebrow="Paso 01 de 02" title="Quitando el fondo">
            <p className="text-sm text-ink-secondary">
              Trabajamos sobre una copia normalizada. El original no se modifica.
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
          <PanelBody eyebrow="Paso 02 de 02" title="Fondo eliminado">
            <p className="text-sm text-ink-secondary">
              Elige un fondo o descarga el PNG con transparencia. Puedes seguir ajustando después.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-ink-secondary">
              <li className="flex gap-2">
                <span aria-hidden="true" className="text-success">
                  ✓
                </span>{" "}
                Transparencia limpia
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="text-success">
                  ✓
                </span>{" "}
                {formatDimensions(state.image)} · listo para exportar
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="text-success">
                  ✓
                </span>{" "}
                Sin metadatos en el archivo final
              </li>
            </ul>
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "edit" })}>
                Editar fondo
              </Button>
              <Button block variant="secondary" onClick={() => dispatch({ type: "compare" })}>
                Comparar antes / después
              </Button>
              <Button block variant="ghost" onClick={() => dispatch({ type: "open_export" })}>
                Descargar PNG
              </Button>
            </div>
          </PanelBody>
        );

      case "editing":
        return (
          <PanelBody eyebrow="Fondo" title="Editando el fondo">
            <fieldset className="mt-4">
              <legend className="text-sm font-semibold text-ink">Colores de estudio</legend>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <BackgroundButton
                  label="Sin fondo"
                  selected={state.background.kind === "transparent"}
                  onClick={() => selectBackground({ kind: "transparent" })}
                  swatchClass="bg-[repeating-conic-gradient(var(--color-checker-a)_0_25%,var(--color-checker-b)_0_50%)] bg-[length:12px_12px]"
                />
                {colorBackgrounds.map((color) => (
                  <BackgroundButton
                    key={color.value}
                    label={color.label}
                    selected={
                      state.background.kind === "color" && state.background.value === color.value
                    }
                    onClick={() => selectBackground({ kind: "color", value: color.value })}
                    swatchStyle={{ backgroundColor: color.value }}
                  />
                ))}
              </div>
            </fieldset>

            <div className="mt-4">
              <label htmlFor="custom-color" className="text-sm font-semibold text-ink">
                Color personalizado
              </label>
              <input
                id="custom-color"
                type="color"
                defaultValue={
                  state.background.kind === "color" ? state.background.value : "#c6f24e"
                }
                onChange={(event) => selectBackground({ kind: "color", value: event.target.value })}
                className="mt-2 h-11 w-full cursor-pointer rounded-[var(--radius-sm)] border border-line bg-panel p-1"
              />
              <p className="mt-1 text-xs text-ink-muted">
                Hex de 6 dígitos. El cambio se aplica en vivo.
              </p>
            </div>

            <fieldset className="mt-4">
              <legend className="text-sm font-semibold text-ink">Degradados</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {gradientBackgrounds.map((gradient) => (
                  <BackgroundButton
                    key={gradient.label}
                    label={gradient.label}
                    selected={
                      state.background.kind === "gradient" &&
                      state.background.value === gradient.value
                    }
                    onClick={() => selectBackground({ kind: "gradient", value: gradient.value })}
                    swatchStyle={{ backgroundImage: gradient.value }}
                  />
                ))}
              </div>
            </fieldset>

            <fieldset className="mt-4">
              <legend className="text-sm font-semibold text-ink">Fondos curados</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {libraryBackgrounds.map((item) => (
                  <BackgroundButton
                    key={item.id}
                    label={item.label}
                    selected={
                      state.background.kind === "library" && state.background.id === item.id
                    }
                    onClick={() => selectBackground({ kind: "library", id: item.id })}
                    swatchStyle={{ backgroundColor: item.value }}
                  />
                ))}
              </div>
            </fieldset>

            <div className="mt-4 rounded-[var(--radius-md)] border border-line bg-subtle p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">Fondo con IA</p>
                <Badge tone={config.features.aiBackgrounds ? "brand" : "neutral"}>
                  {config.features.aiBackgrounds ? "Activo" : "Desactivado"}
                </Badge>
              </div>
              {config.features.aiBackgrounds ? (
                <Button
                  className="mt-2"
                  size="compact"
                  variant="secondary"
                  onClick={() =>
                    selectBackground({
                      kind: "ai",
                      prompt: "Estudio minimalista con luz cálida y sombras suaves",
                    })
                  }
                >
                  Usar fondo IA de ejemplo
                </Button>
              ) : (
                <p className="mt-1 text-xs text-ink-muted">
                  El feature flag <code>aiBackgrounds</code> está apagado. En F09 se conectará el
                  generador real.
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "open_export" })}>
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
          <PanelBody eyebrow="Comparación" title="Antes / Después">
            <p className="text-sm text-ink-secondary">
              Arrastra el tirador o usa las flechas del teclado. La comparación no altera la
              composición.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => dispatch({ type: "back_to_edit" })}>
                Volver al editor
              </Button>
              <Button block variant="secondary" onClick={() => dispatch({ type: "open_export" })}>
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
                <span>Progreso de la demo</span>
                <span>{state.progress} %</span>
              </div>
              <div
                role="progressbar"
                aria-label="Progreso de exportación simulada"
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
            <Button
              className="mt-5"
              variant="secondary"
              block
              onClick={() => dispatch({ type: "export_cancelled" })}
            >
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
            <div className="mt-5 flex flex-col gap-2">
              <Button
                block
                onClick={() => {
                  dispatch({ type: "open_export" });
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

      case "error":
        return (
          <PanelBody eyebrow="Error de procesamiento" title="El recorte no terminó">
            <InlineError
              title="Hubo un problema temporal."
              actionLabel="Reintentar"
              onAction={() => dispatch({ type: "retry" })}
            >
              Tu archivo sigue en memoria y no tienes que volver a subirlo.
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
                Error temporal del servicio. Referencia: <code>{state.error.requestId}</code>
              </p>
            </details>
          </PanelBody>
        );

      case "rateLimited":
        return (
          <PanelBody eyebrow="Límite temporal" title="Espera un momento">
            <p className="text-sm text-ink-secondary">
              Has hecho varios recortes seguidos. Para cuidar el servicio, espera antes de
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

  function selectBackground(background: Background) {
    dispatch({ type: "set_background", background });
    notify(`Fondo aplicado: ${background.kind}.`);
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
      <h2 className="mt-1 text-[length:var(--text-h3)] leading-[var(--text-h3-line)] font-semibold text-ink">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function FileCard({ image }: { readonly image: MockImage }) {
  return (
    <div className="mt-4 flex items-center gap-3 rounded-[var(--radius-md)] border border-line bg-subtle p-3">
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-panel text-lg"
      >
        ▧
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink">{image.name}</p>
        <p className="text-xs text-ink-muted">
          {formatDimensions(image)} · {formatBytes(image.bytes)} · JPG
        </p>
      </div>
    </div>
  );
}

function BackgroundButton({
  label,
  selected,
  onClick,
  swatchClass,
  swatchStyle,
}: {
  readonly label: string;
  readonly selected: boolean;
  readonly onClick: () => void;
  readonly swatchClass?: string;
  readonly swatchStyle?: CSSProperties;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-h-14 cursor-pointer flex-col items-start gap-1 rounded-[var(--radius-sm)] border p-1.5 text-left text-xs font-medium text-ink-secondary transition-colors ${
        selected
          ? "border-link ring-2 ring-[var(--color-focus)]"
          : "border-line hover:border-line-strong"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-7 w-full rounded-[4px] border border-line ${swatchClass ?? ""}`}
        style={swatchStyle}
      />
      <span className="flex w-full items-center justify-between gap-1 px-0.5">
        {label}
        {selected ? <span aria-hidden="true">✓</span> : null}
      </span>
    </button>
  );
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
