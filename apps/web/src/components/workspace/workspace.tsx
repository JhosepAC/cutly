"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LiveRegion } from "@/components/ui/live-region";
import { StatusBar, type StatusTone } from "@/components/ui/status-bar";
import type {
  GeneratedBackgroundAsset,
  UploadedBackgroundAsset,
  UploadedBackgroundInput,
} from "@/components/workspace/background-editor";
import { ExportDialog } from "@/components/workspace/export-dialog";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceStage } from "@/components/workspace/workspace-stage";
import { useCompositionLayers } from "@/hooks/use-composition-images";
import { useAppConfig } from "@/hooks/use-app-config";
import { useImagePaste } from "@/hooks/use-image-paste";
import { analytics } from "@/lib/analytics";
import { collectAiBackgroundIds, collectUploadIds } from "@/lib/composition/history";
import type { LayerImage } from "@/lib/composition/renderer";
import { createGeometry, resetTransform } from "@/lib/composition/transform";
import { announcementFor } from "@/lib/state/announcements";
import { processFailureFromHttpStatus } from "@/lib/state/error-messages";
import {
  describeExportError,
  EXPORT_QUALITY_DEFAULT,
  isAbortError as isExportAbortError,
  runCompositionExport,
  triggerDownload,
  type ExportErrorCopy,
  type ExportFormat,
  type ExportResult,
  type ExportSize,
} from "@/lib/export";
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
  canRedoHistory,
  canSelectFile,
  canUndoHistory,
  hasComposition,
  hasUnsavedChanges,
  processingStages,
  visibleState,
  type Background,
  type SourceImage,
  type Transform,
  type WorkspaceEvent,
  type WorkspaceState,
} from "@/lib/state/machine";
import { useWorkspace, workspaceStore } from "@/lib/state/store";
import { cn } from "@/lib/cn";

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
  exporting: { label: "Exportando", tone: "working" },
  exported: { label: "Descargado", tone: "success" },
  error: { label: "Error de procesamiento", tone: "error" },
  rateLimited: { label: "Límite temporal", tone: "warning" },
  offline: { label: "Sin conexión", tone: "offline" },
  unsaved: { label: "Cambios sin descargar", tone: "warning" },
};

export function Workspace() {
  const { state, lastRejected } = useWorkspace();
  const unsavedChanges = hasUnsavedChanges(state);
  const { config, status: configStatus } = useAppConfig();
  const [toast, setToast] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [liveAssets, setLiveAssets] = useState(() => activeImageAssetCount());
  const [uploadedBackgrounds, setUploadedBackgrounds] = useState<
    Record<string, UploadedBackgroundAsset>
  >({});
  const uploadedRef = useRef<Record<string, UploadedBackgroundAsset>>({});
  const [generatedBackgrounds, setGeneratedBackgrounds] = useState<
    Record<string, GeneratedBackgroundAsset>
  >({});
  const generatedRef = useRef<Record<string, GeneratedBackgroundAsset>>({});
  const [sheetOpen, setSheetOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("png");
  const [exportSize, setExportSize] = useState<ExportSize>("original");
  const [exportQuality, setExportQuality] = useState(EXPORT_QUALITY_DEFAULT);
  const [exportError, setExportError] = useState<ExportErrorCopy | null>(null);
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetTriggerRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const exportInputRef = useRef<{
    readonly source: { readonly width: number; readonly height: number };
    readonly background: Background;
    readonly transform: Transform;
    readonly backgroundImage: LayerImage | null;
    readonly subject: LayerImage | null;
  } | null>(null);
  const exportSettingsRef = useRef({
    format: exportFormat,
    size: exportSize,
    quality: exportQuality,
  });
  const exportMaxEdgeRef = useRef(config.limits.exportMaxEdge);
  const previousStatus = useRef<WorkspaceState["status"]>(state.status);

  const releaseUploadedAsset = useCallback((asset: UploadedBackgroundAsset) => {
    if (asset.url.startsWith("blob:") && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(asset.url);
    }
  }, []);

  const releaseGeneratedAsset = useCallback((asset: GeneratedBackgroundAsset) => {
    if (asset.url.startsWith("blob:") && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(asset.url);
    }
  }, []);

  const handleUploadBackground = useCallback(
    (input: UploadedBackgroundInput) => {
      const asset: UploadedBackgroundAsset = {
        url: input.url,
        name: input.name,
        width: input.width,
        height: input.height,
      };
      const next = { ...uploadedRef.current, [input.id]: asset };
      uploadedRef.current = next;
      setUploadedBackgrounds(next);
      const background: Background = {
        kind: "upload",
        id: input.id,
        name: input.name,
        fit: input.fit,
      };
      if (!workspaceStore.dispatch({ type: "set_background", background })) {
        releaseUploadedAsset(asset);
        const rolledBack = { ...uploadedRef.current };
        delete rolledBack[input.id];
        uploadedRef.current = rolledBack;
        setUploadedBackgrounds(rolledBack);
      }
    },
    [releaseUploadedAsset],
  );

  const handleGeneratedBackground = useCallback((asset: GeneratedBackgroundAsset) => {
    const next = { ...generatedRef.current, [asset.id]: asset };
    generatedRef.current = next;
    setGeneratedBackgrounds(next);
  }, []);

  const dispatch = useCallback((event: WorkspaceEvent) => {
    workspaceStore.dispatch(event);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      const current = workspaceStore.getSnapshot().state;
      if (!canSelectFile(visibleState(current))) {
        notify("Termina o cancela el proceso actual antes de cambiar de imagen.");
        return;
      }
      if (current.status === "offline") {
        if (!workspaceStore.dispatch({ type: "go_online" })) {
          notify("No se pudo reanudar la conexión. Inténtalo de nuevo.");
          return;
        }
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      setExportOpen(false);
      setExportError(null);
      setLastExport(null);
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

  const base = visibleState(state);
  useImagePaste(handleFile, canSelectFile(base));

  // Si el cambio de estado desmonta el control enfocado (el panel se remonta
  // por estado), el foco cae al body: lo llevamos al título del panel. Los
  // efectos de hijos (InlineError, comparación, diálogos) ya han decidido su
  // propio foco antes de llegar aquí.
  const previousPanelStatus = useRef(base.status);
  useEffect(() => {
    const previous = previousPanelStatus.current;
    previousPanelStatus.current = base.status;
    if (previous === base.status) {
      return;
    }
    if (document.activeElement !== document.body) {
      return;
    }
    const heading = sheetRef.current?.querySelector<HTMLElement>("[data-panel-heading]");
    heading?.focus();
  }, [base.status]);

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!unsavedChanges) {
        return;
      }
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [unsavedChanges]);

  // Solo libera al volver a idle desde otro estado, no en el montaje inicial.
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = state.status;
    if (state.status === "idle" && previous !== "idle") {
      abortRef.current?.abort();
      abortRef.current = null;
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      setExportOpen(false);
      setExportError(null);
      setLastExport(null);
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
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      releaseAllImageAssets();
      for (const asset of Object.values(uploadedRef.current)) {
        if (asset.url.startsWith("blob:") && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(asset.url);
        }
      }
      uploadedRef.current = {};
      for (const asset of Object.values(generatedRef.current)) {
        releaseGeneratedAsset(asset);
      }
      generatedRef.current = {};
    };
  }, [releaseGeneratedAsset]);

  // Libera fondos propios que ya no referencia ningún punto del historial.
  useEffect(() => {
    const keep = hasComposition(base) ? collectUploadIds(base.history) : new Set<string>();
    const current = uploadedRef.current;
    const stale = Object.keys(current).filter((id) => !keep.has(id));
    if (stale.length === 0) {
      return;
    }
    const next = { ...current };
    for (const id of stale) {
      const asset = next[id];
      if (asset) {
        releaseUploadedAsset(asset);
      }
      delete next[id];
    }
    uploadedRef.current = next;
    setUploadedBackgrounds(next);
  }, [base, releaseUploadedAsset]);

  // Libera PNG generados que ya no referencia ningún punto del historial.
  useEffect(() => {
    const keep = hasComposition(base) ? collectAiBackgroundIds(base.history) : new Set<string>();
    const current = generatedRef.current;
    const stale = Object.keys(current).filter((id) => !keep.has(id));
    if (stale.length === 0) {
      return;
    }
    const next = { ...current };
    for (const id of stale) {
      const asset = next[id];
      if (asset) {
        releaseGeneratedAsset(asset);
      }
      delete next[id];
    }
    generatedRef.current = next;
    setGeneratedBackgrounds(next);
  }, [base, releaseGeneratedAsset]);

  const compositionActive = hasComposition(base);

  // Ajuste de estado durante el render (sin efectos): al salir de la composición
  // se cierra el sheet y al entrar en edición en móvil se abre una sola vez.
  const [trackedComposition, setTrackedComposition] = useState(compositionActive);
  if (trackedComposition !== compositionActive) {
    setTrackedComposition(compositionActive);
    if (!compositionActive) {
      setSheetOpen(false);
    }
  }
  const [trackedStatus, setTrackedStatus] = useState(base.status);
  if (trackedStatus !== base.status) {
    setTrackedStatus(base.status);
    if ((base.status === "editing" || base.status === "exporting") && isMobile) {
      setSheetOpen(true);
    }
  }

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia("(max-width: 1023px)");
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
  }, []);

  const openExportDialog = useCallback(() => {
    setExportError(null);
    setExportOpen(true);
  }, []);

  const cancelExport = useCallback(() => {
    if (visibleState(workspaceStore.getSnapshot().state).status === "exporting") {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      if (workspaceStore.dispatch({ type: "export_cancelled" })) {
        notify("Exportación cancelada. Tu composición sigue aquí.");
      }
    }
    setExportOpen(false);
    setExportError(null);
  }, [notify]);

  const closeExportDialog = useCallback(() => {
    if (visibleState(workspaceStore.getSnapshot().state).status === "exporting") {
      cancelExport();
      return;
    }
    setExportOpen(false);
    setExportError(null);
  }, [cancelExport]);

  const startExport = useCallback(() => {
    const current = visibleState(workspaceStore.getSnapshot().state);
    if (
      current.status !== "result" &&
      current.status !== "editing" &&
      current.status !== "exported"
    ) {
      return;
    }
    setExportError(null);
    setExportOpen(true);
    workspaceStore.dispatch({ type: "open_export" });
  }, []);

  const reconnect = useCallback(() => {
    if (workspaceStore.dispatch({ type: "go_online" })) {
      notify("Conexión restablecida. El resultado sigue disponible.");
    }
  }, [notify]);

  const use2048Export = useCallback(() => {
    setExportSize("2048");
    startExport();
  }, [startExport]);

  // Foco atrapado y retorno al disparador mientras el bottom sheet está abierto.
  useEffect(() => {
    if (!sheetOpen) {
      return;
    }
    const container = sheetRef.current;
    if (!container) {
      return;
    }
    // Se captura dentro del efecto: el cleanup no debe leer una ref mutable.
    const trigger = sheetTriggerRef.current;
    function focusable(): HTMLElement[] {
      if (!container) {
        return [];
      }
      return Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (element) =>
          !element.hasAttribute("disabled") &&
          !element.hasAttribute("hidden") &&
          !element.closest("[hidden]") &&
          !element.closest("[inert]") &&
          element.getAttribute("aria-hidden") !== "true",
      );
    }
    const initial =
      container.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? container;
    initial.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Tab") {
        return;
      }
      const list = focusable();
      if (list.length === 0) {
        event.preventDefault();
        container?.focus();
        return;
      }
      const first = list[0] as HTMLElement;
      const last = list[list.length - 1] as HTMLElement;
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !container?.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !container?.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (trigger && trigger.isConnected !== false && typeof trigger.focus === "function") {
        trigger.focus();
      }
    };
  }, [sheetOpen]);

  // Atajos de teclado del editor (F10): undo/redo, reset, exportar y cerrar.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // Con el diálogo de exportación abierto, Escape y el foco son suyos.
      if (exportOpen) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const editable = Boolean(
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable),
      );

      const current = workspaceStore.getSnapshot().state;

      if (event.key === "Escape") {
        if (sheetOpen) {
          event.preventDefault();
          setSheetOpen(false);
          return;
        }
        if (visibleState(current).status === "comparing") {
          event.preventDefault();
          dispatch({ type: "back_to_edit" });
        }
        return;
      }

      if (editable) {
        return;
      }

      const visible = visibleState(current);
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === "z") {
        if (event.shiftKey) {
          if (canRedoHistory(visible)) {
            event.preventDefault();
            dispatch({ type: "redo" });
          }
        } else if (canUndoHistory(visible)) {
          event.preventDefault();
          dispatch({ type: "undo" });
        }
        return;
      }
      if (mod && key === "y") {
        if (canRedoHistory(visible)) {
          event.preventDefault();
          dispatch({ type: "redo" });
        }
        return;
      }
      if (event.altKey && key === "r") {
        const comp = hasComposition(visible) ? visible : undefined;
        if (comp && (comp.status === "editing" || comp.status === "result")) {
          event.preventDefault();
          dispatch({
            type: "set_transform",
            transform: resetTransform(
              createGeometry({ width: comp.image.width, height: comp.image.height }),
            ),
          });
        }
        return;
      }
      if (mod && key === "e") {
        if (
          visible.status === "result" ||
          visible.status === "editing" ||
          visible.status === "exported"
        ) {
          event.preventDefault();
          openExportDialog();
        }
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dispatch, exportOpen, openExportDialog, sheetOpen, state.status]);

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

  const image = "image" in base ? base.image : undefined;
  const background = "background" in base ? base.background : undefined;
  const transform = "transform" in base ? base.transform : undefined;
  const uploadBackgroundUrl =
    background?.kind === "upload" ? (uploadedBackgrounds[background.id]?.url ?? null) : null;
  const aiBackgroundUrl =
    background?.kind === "ai" && background.id
      ? (generatedBackgrounds[background.id]?.url ?? null)
      : null;
  const layers = useCompositionLayers({
    image,
    background,
    uploadBackgroundUrl,
    aiBackgroundUrl,
  });

  // El efecto de exportación solo depende del estado; las entradas y opciones se
  // leen de refs para que los cambios de progreso no relancen el trabajo.
  useEffect(() => {
    if (image && background && transform) {
      exportInputRef.current = {
        source: { width: image.width, height: image.height },
        background,
        transform,
        backgroundImage: layers.backgroundImage,
        subject: layers.subject,
      };
    }
    exportSettingsRef.current = { format: exportFormat, size: exportSize, quality: exportQuality };
    exportMaxEdgeRef.current = config.limits.exportMaxEdge;
  }, [
    image,
    background,
    transform,
    layers.backgroundImage,
    layers.subject,
    exportFormat,
    exportSize,
    exportQuality,
    config.limits.exportMaxEdge,
  ]);

  useEffect(() => {
    if (base.status !== "exporting") {
      return;
    }
    const input = exportInputRef.current;
    const settings = exportSettingsRef.current;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    let active = true;

    if (!input) {
      workspaceStore.dispatch({ type: "export_cancelled" });
      exportAbortRef.current = null;
      return;
    }

    void (async () => {
      try {
        const result = await runCompositionExport({
          image: input.source,
          background: input.background,
          transform: input.transform,
          backgroundImage: input.backgroundImage,
          subject: input.subject,
          format: settings.format,
          size: settings.size,
          quality: settings.quality,
          maxEdge: exportMaxEdgeRef.current,
          signal: controller.signal,
          releaseSurface: true,
          onProgress: (progress) => {
            if (!controller.signal.aborted) {
              workspaceStore.dispatch({ type: "export_progress", progress });
            }
          },
        });
        if (!active || controller.signal.aborted) {
          return;
        }
        triggerDownload(result.blob, result.filename);
        setLastExport(result);
        setExportOpen(false);
        setExportError(null);
        workspaceStore.dispatch({ type: "export_succeeded" });
        notify(
          result.reduced
            ? `Descargado ${result.filename}. Se redujo el tamaño a ${result.width} × ${result.height} px por los límites del navegador.`
            : `Descargado ${result.filename}.`,
        );
      } catch (error) {
        if (!active || controller.signal.aborted || isExportAbortError(error)) {
          return;
        }
        // La máquina vuelve a edición conservando la composición; el diálogo
        // sigue abierto con el error para reintentar o reducir el tamaño.
        workspaceStore.dispatch({ type: "export_cancelled" });
        setExportError(describeExportError(error));
        setExportOpen(true);
      } finally {
        if (exportAbortRef.current === controller) {
          exportAbortRef.current = null;
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [base.status, notify]);

  function openFondoSheet() {
    const current = visibleState(workspaceStore.getSnapshot().state);
    if (hasComposition(current)) {
      if (current.status === "result" || current.status === "exported") {
        dispatch({ type: "edit" });
      } else if (current.status === "comparing") {
        dispatch({ type: "back_to_edit" });
      }
    }
    setSheetOpen(true);
  }

  function toggleCompare() {
    if (base.status === "comparing") {
      dispatch({ type: "back_to_edit" });
    } else if (base.status === "result" || base.status === "editing") {
      dispatch({ type: "compare" });
    }
  }

  const canDownload =
    base.status === "result" || base.status === "editing" || base.status === "exported";
  const mobileActionClasses =
    "inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-[var(--radius-md)] px-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:text-ink-muted";

  return (
    <main id="contenido" tabIndex={-1} className="pb-28 outline-none lg:pb-16">
      <h1 className="sr-only">Editor de Cutly</h1>
      <div className="mx-auto w-full max-w-[var(--container-max)] px-[var(--container-pad)] pt-6">
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-line bg-subtle p-3 text-sm text-ink-secondary">
          <Badge tone="brand">F14</Badge>
          <Badge tone="brand">F13</Badge>
          <Badge tone="brand">F12</Badge>
          <Badge tone="brand">F10</Badge>
          <Badge tone="brand">F06</Badge>
          <p className="min-w-0 flex-1 basis-64">
            Carga, validación, orientación EXIF y preview son reales y locales (F06). El editor de
            fondos y la composición en canvas funcionan en tiempo real (F10), la exportación local
            PNG, JPG o WebP está disponible (F12) y la comparación, los estados y la recuperación de
            errores se refuerzan en F13. En F14 el editor se carga en diferido, la exportación 4096
            añade refinado guiado en worker y la memoria se libera tras cada exportación; el recorte
            del sujeto sigue siendo una máscara simulada.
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
            disabled={!canDownload}
            onClick={() => {
              analytics.track({ name: "cta_click", props: { id: "download" } });
              openExportDialog();
            }}
          >
            Descargar
          </Button>
        </div>

        {state.status === "offline" ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-line bg-warning-bg p-3 text-sm text-warning">
            <p className="min-w-0 flex-1 basis-64">
              <strong>Sigues dentro</strong>. Sin conexión. Puedes seguir editando y exportar el
              resultado que ya tienes.
            </p>
            <Button size="compact" variant="secondary" onClick={reconnect}>
              Reintentar conexión
            </Button>
          </div>
        ) : null}

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--panel-width)]">
          <WorkspaceStage
            image={image}
            background={background}
            transform={transform}
            comparing={base.status === "comparing"}
            simulated={base.status !== "ready"}
            uploadBackgroundUrl={uploadBackgroundUrl}
            aiBackgroundUrl={aiBackgroundUrl}
            layers={layers}
          />
          {sheetOpen ? (
            <div
              aria-hidden="true"
              data-sheet-backdrop=""
              onClick={closeSheet}
              className="fixed inset-0 z-[var(--z-dialog)] bg-[var(--color-scrim)] lg:hidden"
            />
          ) : null}
          <div
            ref={sheetRef}
            id="editor-sheet"
            role={sheetOpen ? "dialog" : undefined}
            aria-modal={sheetOpen ? true : undefined}
            aria-labelledby={sheetOpen ? "editor-sheet-title" : undefined}
            tabIndex={-1}
            {...(isMobile && !sheetOpen ? { inert: true } : {})}
            className={cn(
              "lg:static lg:z-auto lg:block lg:max-h-none lg:overflow-visible lg:rounded-none lg:shadow-none",
              sheetOpen
                ? "fixed inset-x-0 bottom-0 z-[var(--z-dialog)] block max-h-[86dvh] overflow-y-auto rounded-t-[var(--radius-lg)] shadow-[var(--shadow-lg)]"
                : "hidden lg:block",
            )}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel/95 px-4 py-1 backdrop-blur lg:hidden">
              <p id="editor-sheet-title" className="text-sm font-semibold text-ink">
                Editar fondo
              </p>
              <button
                type="button"
                aria-label="Cerrar panel de edición"
                onClick={closeSheet}
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-xl text-ink-secondary transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <WorkspacePanel
              key={base.status}
              state={base}
              config={config}
              dispatch={dispatch}
              notify={notify}
              onFile={handleFile}
              uploadProgress={uploadProgress}
              uploadedBackgrounds={uploadedBackgrounds}
              generatedBackgrounds={generatedBackgrounds}
              onUploadBackground={handleUploadBackground}
              onGeneratedBackground={handleGeneratedBackground}
              onOpenExport={openExportDialog}
              onCancelExport={cancelExport}
              lastExport={lastExport}
            />
          </div>
        </div>

        <DemoTools
          state={state}
          dispatch={dispatch}
          lastRejected={lastRejected}
          configVersion={config.version}
          configStatus={configStatus}
          flags={config.features}
          liveAssets={liveAssets}
          uploadedBackgrounds={Object.keys(uploadedBackgrounds).length}
          generatedBackgrounds={Object.keys(generatedBackgrounds).length}
        />
      </div>

      <nav
        aria-label="Acciones del editor"
        className="fixed inset-x-0 bottom-0 z-[var(--z-header)] border-t border-line bg-panel/95 px-3 py-2 backdrop-blur lg:hidden"
      >
        <div className="mx-auto flex max-w-[var(--container-max)] gap-2">
          {compositionActive ? (
            <>
              <button
                ref={sheetTriggerRef}
                type="button"
                aria-expanded={sheetOpen}
                aria-controls="editor-sheet"
                aria-haspopup="dialog"
                onClick={openFondoSheet}
                className={`${mobileActionClasses} bg-brand text-brand-ink hover:bg-brand-hover`}
              >
                Fondo
              </button>
              <button
                type="button"
                onClick={toggleCompare}
                disabled={
                  base.status !== "result" &&
                  base.status !== "editing" &&
                  base.status !== "comparing"
                }
                className={`${mobileActionClasses} border border-line-strong bg-panel text-ink hover:bg-subtle`}
              >
                {base.status === "comparing" ? "Editor" : "Comparar"}
              </button>
              <button
                type="button"
                disabled={!canDownload}
                onClick={() => openExportDialog()}
                className={`${mobileActionClasses} border border-line-strong bg-panel text-ink hover:bg-subtle`}
              >
                Descargar
              </button>
            </>
          ) : (
            <button
              ref={sheetTriggerRef}
              type="button"
              aria-expanded={sheetOpen}
              aria-controls="editor-sheet"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
              className={`${mobileActionClasses} bg-brand text-brand-ink hover:bg-brand-hover`}
            >
              Abrir editor
            </button>
          )}
        </div>
      </nav>

      <LiveRegion id="live-region" message={announcementFor(state)} />
      <ExportDialog
        open={exportOpen}
        exporting={base.status === "exporting"}
        progress={base.status === "exporting" ? base.progress : 0}
        format={exportFormat}
        size={exportSize}
        quality={exportQuality}
        source={image ? { width: image.width, height: image.height } : { width: 800, height: 1000 }}
        maxEdge={config.limits.exportMaxEdge}
        error={exportError}
        onFormatChange={setExportFormat}
        onSizeChange={setExportSize}
        onQualityChange={setExportQuality}
        onClose={closeExportDialog}
        onConfirm={startExport}
        onRetry={startExport}
        onUse2048={use2048Export}
      />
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
          className="fixed bottom-20 left-1/2 z-[var(--z-toast)] w-[min(92vw,28rem)] -translate-x-1/2 rounded-[var(--radius-md)] border border-line bg-panel p-3 text-sm text-ink shadow-[var(--shadow-lg)] lg:bottom-4"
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
  uploadedBackgrounds,
  generatedBackgrounds,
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
  readonly uploadedBackgrounds: number;
  readonly generatedBackgrounds: number;
}) {
  const canGoOffline = state.status !== "offline" && state.status !== "unsaved";
  const isProcessing = state.status === "processing";

  function simulateHttpFailure(status: number, requestId: string) {
    const failure = processFailureFromHttpStatus(status);
    if (failure.kind === "rate_limited") {
      dispatch({ type: "rate_limited", retryAt: Date.now() + 20_000 });
      return;
    }
    dispatch({ type: "processing_failed", code: failure.code, requestId });
  }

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
              onClick={() => simulateHttpFailure(504, "req_demo_timeout")}
            >
              Forzar timeout
            </Button>
            <Button
              size="compact"
              variant="secondary"
              disabled={!isProcessing}
              onClick={() => simulateHttpFailure(503, "req_demo_server")}
            >
              Forzar error 5xx
            </Button>
            <Button
              size="compact"
              variant="secondary"
              disabled={!isProcessing}
              onClick={() =>
                dispatch({
                  type: "processing_failed",
                  code: "network",
                  requestId: "req_demo_network",
                })
              }
            >
              Forzar fallo de red
            </Button>
            <Button
              size="compact"
              variant="secondary"
              disabled={!isProcessing}
              onClick={() => simulateHttpFailure(429, "req_demo_rate")}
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
              Fondos propios vivos: <code>{uploadedBackgrounds}</code>
            </li>
            <li>
              Fondos IA vivos: <code>{generatedBackgrounds}</code>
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
