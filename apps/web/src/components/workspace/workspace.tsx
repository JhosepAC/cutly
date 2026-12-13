"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LiveRegion } from "@/components/ui/live-region";
import { StatusBar, type StatusTone } from "@/components/ui/status-bar";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceStage } from "@/components/workspace/workspace-stage";
import { useAppConfig } from "@/hooks/use-app-config";
import { analytics } from "@/lib/analytics";
import {
  processingStages,
  type Background,
  type MockImage,
  type WorkspaceEvent,
  type WorkspaceState,
} from "@/lib/state/machine";
import { useWorkspace, workspaceStore } from "@/lib/state/store";

const statusCopy: Record<
  WorkspaceState["status"],
  { readonly label: string; readonly tone: StatusTone }
> = {
  idle: { label: "Demo lista", tone: "idle" },
  validating: { label: "Comprobando imagen", tone: "working" },
  invalid: { label: "Archivo no válido", tone: "error" },
  ready: { label: "Lista para recortar", tone: "idle" },
  processing: { label: "Quitando el fondo", tone: "working" },
  result: { label: "Resultado listo", tone: "success" },
  editing: { label: "Editando el fondo", tone: "success" },
  comparing: { label: "Comparando antes / después", tone: "idle" },
  exporting: { label: "Exportando", tone: "working" },
  exported: { label: "Descargado", tone: "success" },
  error: { label: "Error de procesamiento", tone: "error" },
  rateLimited: { label: "Límite temporal", tone: "warning" },
  offline: { label: "Sin conexión", tone: "offline" },
  unsaved: { label: "Cambios sin descargar", tone: "warning" },
};

const announcements: Record<WorkspaceState["status"], string> = {
  idle: "Demo lista. Elige una imagen de ejemplo.",
  validating: "Comprobando la imagen.",
  invalid: "El archivo no es válido. Puedes elegir otro.",
  ready: "Imagen lista. Ya puedes quitar el fondo.",
  processing: "Quitando el fondo. Puedes cancelar y conservar la imagen.",
  result: "Resultado listo. Puedes editar el fondo o descargar.",
  editing: "Editando el fondo.",
  comparing: "Comparando antes y después.",
  exporting: "Preparando la descarga.",
  exported: "Descarga completada.",
  error: "El recorte no terminó. Puedes reintentar.",
  rateLimited: "Límite temporal activo. Espera antes de reintentar.",
  offline: "Sin conexión. Puedes seguir con lo que ya tienes.",
  unsaved: "Diálogo de cambios sin descargar.",
};

function visibleState(
  state: WorkspaceState,
): Exclude<WorkspaceState, { status: "offline" | "unsaved" }> {
  return state.status === "offline" || state.status === "unsaved" ? state.returnTo : state;
}

export function Workspace() {
  const { state, revision, lastRejected } = useWorkspace();
  const { config, status: configStatus } = useAppConfig();
  const [toast, setToast] = useState<string | null>(null);

  const dispatch = useCallback((event: WorkspaceEvent) => {
    workspaceStore.dispatch(event);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  const validatingId = state.status === "validating" ? state.image.id : null;
  useEffect(() => {
    if (!validatingId) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (validatingId === "mock-invalid") {
        workspaceStore.dispatch({ type: "validation_failed", reason: "format" });
      } else if (validatingId === "mock-large") {
        workspaceStore.dispatch({ type: "validation_failed", reason: "size" });
      } else {
        workspaceStore.dispatch({ type: "validation_ok" });
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [validatingId]);

  const processingStage = state.status === "processing" ? state.stage : null;
  useEffect(() => {
    if (!processingStage) {
      return;
    }
    if (processingStage === "done") {
      const timer = window.setTimeout(() => {
        workspaceStore.dispatch({ type: "processing_succeeded" });
      }, 550);
      return () => window.clearTimeout(timer);
    }

    const index = processingStages.indexOf(processingStage);
    const next = processingStages[index + 1];
    if (!next) {
      return;
    }
    const timer = window.setTimeout(() => {
      workspaceStore.dispatch({ type: "processing_stage", stage: next });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [processingStage]);

  const processingImageId = state.status === "processing" ? state.image.id : null;
  useEffect(() => {
    if (!processingImageId) {
      return;
    }
    const timer = window.setTimeout(() => {
      workspaceStore.dispatch({ type: "processing_slow" });
    }, 12_000);
    return () => window.clearTimeout(timer);
  }, [processingImageId]);

  const exportProgress = state.status === "exporting" ? state.progress : null;
  useEffect(() => {
    if (exportProgress === null) {
      return;
    }
    if (exportProgress >= 100) {
      const timer = window.setTimeout(() => {
        workspaceStore.dispatch({ type: "export_succeeded" });
      }, 250);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      workspaceStore.dispatch({ type: "export_progress", progress: exportProgress + 10 });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [exportProgress]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const previousStatus = useRef<WorkspaceState["status"]>(state.status);
  useEffect(() => {
    const from = previousStatus.current;
    if (from !== state.status) {
      analytics.track({ name: "state_change", props: { from, to: state.status } });
      if (state.status === "error" || state.status === "invalid") {
        analytics.track({ name: "error_shown", props: { code: state.status } });
      }
      previousStatus.current = state.status;
    }
  }, [state.status]);

  const base = visibleState(state);
  const image = "image" in base ? base.image : undefined;
  const background = "background" in base ? base.background : undefined;

  return (
    <main id="contenido" className="pb-16">
      <h1 className="sr-only">Editor de Cutly (demo F05)</h1>
      <div className="mx-auto w-full max-w-[var(--container-max)] px-[var(--container-pad)] pt-6">
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-line bg-subtle p-3 text-sm text-ink-secondary">
          <Badge tone="brand">Demo F05</Badge>
          <p className="min-w-0 flex-1">
            Sin IA real ni archivos reales: carga, proceso y resultado son mocks. El flujo y la
            máquina de estados sí son los definitivos.
          </p>
          <Badge tone={configStatus === "error" ? "warning" : "neutral"}>
            Config {configStatus === "loading" ? "cargando" : config.version}
          </Badge>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <StatusBar {...statusCopy[state.status]} className="mr-auto" />
          <Button
            size="compact"
            variant="ghost"
            onClick={() => {
              analytics.track({ name: "cta_click", props: { id: "new_image" } });
              dispatch({ type: "request_new_image" });
            }}
          >
            Nueva imagen
          </Button>
          <Button
            size="compact"
            variant="secondary"
            disabled={
              state.status !== "result" && state.status !== "editing" && state.status !== "exported"
            }
            onClick={() => {
              analytics.track({ name: "cta_click", props: { id: "download" } });
              dispatch({ type: "open_export" });
            }}
          >
            Descargar
          </Button>
        </div>

        {state.status === "offline" ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-line bg-warning-bg p-3 text-sm text-warning">
            <p className="min-w-0 flex-1">
              <strong>Sin conexión.</strong> Puedes seguir editando y exportar el resultado que ya
              tienes.
            </p>
            <Button
              size="compact"
              variant="secondary"
              onClick={() => dispatch({ type: "go_online" })}
            >
              Reintentar
            </Button>
          </div>
        ) : null}

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--panel-width)]">
          <WorkspaceStage
            image={image}
            background={background}
            comparing={base.status === "comparing"}
            label={
              image
                ? `${image.name} · ${image.width} × ${image.height} px · mock`
                : "Composición de demostración"
            }
          />
          <WorkspacePanel
            key={state.status}
            state={state}
            config={config}
            dispatch={dispatch}
            notify={notify}
          />
        </div>

        <DemoTools
          state={state}
          dispatch={dispatch}
          lastRejected={lastRejected}
          configVersion={config.version}
          configStatus={configStatus}
          flags={config.features}
        />
      </div>

      <LiveRegion key={revision} message={announcements[state.status]} />
      <Dialog
        open={state.status === "unsaved"}
        title="¿Salir sin descargar?"
        onClose={() => dispatch({ type: "cancel_leave" })}
        footer={
          <>
            <Button onClick={() => dispatch({ type: "cancel_leave" })}>Seguir editando</Button>
            <Button variant="secondary" onClick={() => dispatch({ type: "confirm_leave" })}>
              Salir sin descargar
            </Button>
          </>
        }
      >
        <p>
          Has ajustado el fondo o el encuadre. Si sales ahora, perderás esos cambios. Puedes seguir
          editando o descargar primero.
        </p>
      </Dialog>

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-[var(--z-toast)] w-[min(92vw,28rem)] -translate-x-1/2 rounded-[var(--radius-md)] border border-line bg-panel p-3 text-sm text-ink shadow-[var(--shadow-lg)]"
        >
          {toast}
        </div>
      ) : null}
    </main>
  );
}

function DemoTools({
  state,
  dispatch,
  lastRejected,
  configVersion,
  configStatus,
  flags,
}: {
  readonly state: WorkspaceState;
  readonly dispatch: (event: WorkspaceEvent) => void;
  readonly lastRejected: { readonly event: string; readonly from: string } | null;
  readonly configVersion: string;
  readonly configStatus: string;
  readonly flags: {
    readonly aiBackgrounds: boolean;
    readonly managedFallback: boolean;
    readonly idempotency: boolean;
  };
}) {
  const canGoOffline = state.status !== "offline" && state.status !== "unsaved";
  const isProcessing = state.status === "processing";

  return (
    <details className="mt-8 rounded-[var(--radius-md)] border border-dashed border-line-strong bg-panel p-4 text-sm">
      <summary className="min-h-11 cursor-pointer content-center font-semibold text-ink">
        Herramientas de demo (solo F05, nunca en producto)
      </summary>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <p className="font-medium text-ink">Forzar estados</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="compact"
              variant="secondary"
              onClick={() => {
                analytics.track({ name: "demo_reset" });
                dispatch({ type: "reset" });
              }}
            >
              Reiniciar demo
            </Button>
            <Button
              size="compact"
              variant="secondary"
              disabled={!canGoOffline}
              onClick={() => dispatch({ type: "go_offline" })}
            >
              Simular sin conexión
            </Button>
            <Button
              size="compact"
              variant="secondary"
              disabled={!isProcessing}
              onClick={() => dispatch({ type: "processing_failed", requestId: "req_demo_8f2c" })}
            >
              Forzar error
            </Button>
            <Button
              size="compact"
              variant="secondary"
              disabled={!isProcessing}
              onClick={() => dispatch({ type: "rate_limited", retryAt: Date.now() + 20_000 })}
            >
              Forzar límite (20 s)
            </Button>
          </div>
        </div>
        <div>
          <p className="font-medium text-ink">Configuración y diagnóstico</p>
          <ul className="mt-2 space-y-1 text-xs text-ink-secondary">
            <li>
              Estado actual: <code>{state.status}</code>
            </li>
            <li>
              Config: <code>{configVersion}</code> ({configStatus})
            </li>
            <li>
              Flags: IA {String(flags.aiBackgrounds)} · fallback {String(flags.managedFallback)} ·
              idempotencia {String(flags.idempotency)}
            </li>
            <li>
              Última transición rechazada:{" "}
              {lastRejected ? (
                <code>
                  {lastRejected.event} desde {lastRejected.from}
                </code>
              ) : (
                "ninguna"
              )}
            </li>
          </ul>
        </div>
      </div>
    </details>
  );
}

/** Reexportado para tests de integración que necesitan un fondo inicial. */
export type { Background, MockImage };
