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
import { useImagePaste } from "@/hooks/use-image-paste";
import { analytics } from "@/lib/analytics";
import {
  activeImageAssetCount,
  registerImageAsset,
  releaseAllImageAssets,
  releaseImageAsset,
} from "@/lib/image/assets";
import { takePendingUpload } from "@/lib/image/pending-upload";
import { prepareImageFile } from "@/lib/image/pipeline";
import { isAbortError } from "@/lib/image/read";
import {
  canSelectFile,
  processingStages,
  type Background,
  type SourceImage,
  type WorkspaceEvent,
  type WorkspaceState,
} from "@/lib/state/machine";
import { useWorkspace, workspaceStore } from "@/lib/state/store";

const statusCopy: Record<
  WorkspaceState["status"],
  { readonly label: string; readonly tone: StatusTone }
> = {
  idle: { label: "Lista para cargar", tone: "idle" },
  validating: { label: "Comprobando imagen", tone: "working" },
  invalid: { label: "Archivo no válido", tone: "error" },
  ready: { label: "Imagen lista", tone: "idle" },
  processing: { label: "Procesando (simulado)", tone: "working" },
  result: { label: "Resultado simulado", tone: "success" },
  editing: { label: "Editando fondo (simulado)", tone: "success" },
  comparing: { label: "Comparando (simulado)", tone: "idle" },
  exporting: { label: "Exportando (simulado)", tone: "working" },
  exported: { label: "Descargado (simulado)", tone: "success" },
  error: { label: "Error de procesamiento", tone: "error" },
  rateLimited: { label: "Límite temporal", tone: "warning" },
  offline: { label: "Sin conexión", tone: "offline" },
  unsaved: { label: "Cambios sin descargar", tone: "warning" },
};

const announcements: Record<WorkspaceState["status"], string> = {
  idle: "Listo. Elige, arrastra o pega una imagen para empezar.",
  validating: "Comprobando la imagen y corrigiendo la orientación.",
  invalid: "El archivo no es válido. Puedes elegir otro.",
  ready: "Imagen validada y lista. Preview disponible.",
  processing: "Procesamiento simulado en curso. Puedes cancelar y conservar la imagen.",
  result: "Resultado simulado. Puedes editar el fondo o descargar.",
  editing: "Editando el fondo de la composición simulada.",
  comparing: "Comparando antes y después (simulado).",
  exporting: "Preparando la descarga simulada.",
  exported: "Descarga simulada completada.",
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
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [liveAssets, setLiveAssets] = useState(() => activeImageAssetCount());
  const abortRef = useRef<AbortController | null>(null);
  const previousStatus = useRef<WorkspaceState["status"]>(state.status);

  const dispatch = useCallback((event: WorkspaceEvent) => {
    workspaceStore.dispatch(event);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      const current = workspaceStore.getSnapshot().state;
      if (!canSelectFile(current)) {
        notify("Termina o cancela el proceso actual antes de cambiar de imagen.");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      releaseAllImageAssets();
      setLiveAssets(0);
      setUploadProgress(0);

      const accepted = workspaceStore.dispatch({
        type: "select_file",
        file: { name: file.name, bytes: file.size },
      });
      if (!accepted) {
        setUploadProgress(null);
        return;
      }

      try {
        const result = await prepareImageFile(file, {
          limits: config.limits,
          signal: controller.signal,
          onProgress: (value) => {
            if (!controller.signal.aborted) {
              setUploadProgress(value);
            }
          },
        });

        if (controller.signal.aborted) {
          if (result.ok) {
            releaseImageAsset(result.image);
            setLiveAssets(activeImageAssetCount());
          }
          return;
        }

        if (result.ok) {
          registerImageAsset(result.image);
          setLiveAssets(activeImageAssetCount());
          const ok = workspaceStore.dispatch({ type: "validation_ok", image: result.image });
          if (!ok) {
            releaseImageAsset(result.image);
            setLiveAssets(activeImageAssetCount());
          }
        } else {
          workspaceStore.dispatch({ type: "validation_failed", reason: result.reason });
        }
      } catch (error) {
        if (!isAbortError(error) && workspaceStore.getSnapshot().state.status === "validating") {
          workspaceStore.dispatch({ type: "validation_failed", reason: "damaged" });
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setUploadProgress(null);
        }
      }
    },
    [config.limits, notify],
  );

  useImagePaste(handleFile, canSelectFile(state));

  // Solo libera al volver a idle desde otro estado, no en el montaje inicial.
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = state.status;
    if (state.status === "idle" && previous !== "idle") {
      abortRef.current?.abort();
      abortRef.current = null;
      releaseAllImageAssets();
      setLiveAssets(0);
      setUploadProgress(null);
    }
  }, [state.status]);

  // Consume el archivo elegido en la landing. Se difiere un tick para que el
  // doble montaje de StrictMode (montar → limpiar → montar) no aborte la carga
  // antes de empezar: el cleanup del primer montaje solo cancela un trabajo que
  // todavía no ha comenzado.
  useEffect(() => {
    const timer = setTimeout(() => {
      const file = takePendingUpload();
      if (file) {
        void handleFile(file);
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [handleFile]);

  // Al desmontar de verdad se cancela la carga en curso y se liberan las URLs.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      releaseAllImageAssets();
    };
  }, []);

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

  const analyticsStatus = useRef<WorkspaceState["status"]>(state.status);
  useEffect(() => {
    const from = analyticsStatus.current;
    if (from !== state.status) {
      analytics.track({ name: "state_change", props: { from, to: state.status } });
      if (state.status === "error" || state.status === "invalid") {
        analytics.track({ name: "error_shown", props: { code: state.status } });
      }
      analyticsStatus.current = state.status;
    }
  }, [state.status]);

  const base = visibleState(state);
  const image = "image" in base ? base.image : undefined;
  const background = "background" in base ? base.background : undefined;

  return (
    <main id="contenido" className="pb-16">
      <h1 className="sr-only">Editor de Cutly</h1>
      <div className="mx-auto w-full max-w-[var(--container-max)] px-[var(--container-pad)] pt-6">
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-line bg-subtle p-3 text-sm text-ink-secondary">
          <Badge tone="brand">F06</Badge>
          <p className="min-w-0 flex-1">
            Carga, validación, orientación EXIF y preview son reales y locales. El recorte con IA y
            la composición siguen siendo simulados.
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
            simulated={base.status !== "ready"}
          />
          <WorkspacePanel
            key={state.status}
            state={state}
            config={config}
            dispatch={dispatch}
            notify={notify}
            onFile={handleFile}
            uploadProgress={uploadProgress}
          />
        </div>

        <DemoTools
          state={state}
          dispatch={dispatch}
          lastRejected={lastRejected}
          configVersion={config.version}
          configStatus={configStatus}
          flags={config.features}
          liveAssets={liveAssets}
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
  liveAssets,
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
  readonly liveAssets: number;
}) {
  const canGoOffline = state.status !== "offline" && state.status !== "unsaved";
  const isProcessing = state.status === "processing";

  return (
    <details className="mt-8 rounded-[var(--radius-md)] border border-dashed border-line-strong bg-panel p-4 text-sm">
      <summary className="min-h-11 cursor-pointer content-center font-semibold text-ink">
        Herramientas de demo (nunca en producto)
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
              Assets de imagen vivos: <code>{liveAssets}</code>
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

/** Reexportado para tests de integración que necesitan una composición inicial. */
export type { Background, SourceImage };
