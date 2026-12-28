/**
 * Máquina de estados del workspace de Cutly (F05, extendida en F06 y F10).
 *
 * Es deliberadamente pura: no conoce React, red, timers ni el DOM. El store y la
 * UI envían eventos; `transition` devuelve el siguiente estado o lanza
 * `InvalidTransitionError` si la transición no está permitida.
 *
 * En F06 la carga y la validación son reales. F10 añade el documento de
 * composición (fondo + transformación) con historial acotado para undo/redo.
 */

import type { InvalidReason, SourceImage } from "@/lib/image/types";

export type { InvalidReason, SourceImage } from "@/lib/image/types";
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from "@/lib/composition/history";
import {
  defaultTransform,
  initialComposition,
  isInitialComposition,
  sameComposition,
  transparentBackground,
  type Background,
  type CompositionDoc,
  type HistoryState,
  type Transform,
} from "@/lib/composition/model";
import { clampTransform, createGeometry } from "@/lib/composition/transform";

export type {
  Background,
  CompositionDoc,
  GradientStop,
  HistoryState,
  Transform,
} from "@/lib/composition/model";
export { transparentBackground } from "@/lib/composition/model";

export type ProcessingStage = "checking" | "uploading" | "removing" | "refining" | "done";

export const processingStages: readonly ProcessingStage[] = [
  "checking",
  "uploading",
  "removing",
  "refining",
  "done",
];

/** Etiquetas visibles y anunciadas de las 5 etapas; nunca porcentajes. */
export const stageLabels: Record<ProcessingStage, string> = {
  checking: "Comprobando imagen",
  uploading: "Subiendo la copia",
  removing: "Quitando el fondo",
  refining: "Refinando bordes",
  done: "Listo",
};

export function stageIndex(stage: ProcessingStage): number {
  return processingStages.indexOf(stage);
}

/** Archivo elegido que todavía no ha pasado la validación. */
export interface PendingImage {
  readonly name: string;
  readonly bytes: number;
}

export type ProcessErrorCode = "processing_failed" | "timeout" | "server_error" | "network";

export interface ProcessError {
  readonly code: ProcessErrorCode;
  readonly requestId: string;
}

interface WithImage {
  readonly image: SourceImage;
}

interface WithComposition extends WithImage {
  readonly background: Background;
  readonly transform: Transform;
  readonly history: HistoryState<CompositionDoc>;
  readonly dirty: boolean;
}

export type WorkspaceState =
  | { readonly status: "idle" }
  | { readonly status: "validating"; readonly file: PendingImage }
  | {
      readonly status: "invalid";
      readonly file: PendingImage;
      readonly reason: InvalidReason;
    }
  | ({ readonly status: "ready" } & WithImage)
  | ({
      readonly status: "processing";
      readonly stage: ProcessingStage;
      readonly longRunning: boolean;
    } & WithImage)
  | ({ readonly status: "result" } & WithComposition)
  | ({ readonly status: "editing" } & WithComposition)
  | ({ readonly status: "comparing" } & WithComposition)
  | ({
      readonly status: "exporting";
      readonly progress: number;
    } & WithComposition)
  | ({ readonly status: "exported" } & WithComposition)
  | ({ readonly status: "error"; readonly error: ProcessError } & WithImage)
  | ({ readonly status: "rateLimited"; readonly retryAt: number } & WithImage)
  | { readonly status: "offline"; readonly returnTo: OnlineState }
  | { readonly status: "unsaved"; readonly returnTo: OnlineState };

export type OnlineState = Exclude<WorkspaceState, { status: "offline" | "unsaved" }>;

export type WorkspaceEvent =
  | { readonly type: "select_file"; readonly file: PendingImage }
  | { readonly type: "validation_ok"; readonly image: SourceImage }
  | { readonly type: "validation_failed"; readonly reason: InvalidReason }
  | { readonly type: "start_processing" }
  | { readonly type: "processing_stage"; readonly stage: ProcessingStage }
  | { readonly type: "processing_slow" }
  | { readonly type: "processing_succeeded" }
  | { readonly type: "processing_cancelled" }
  | {
      readonly type: "processing_failed";
      readonly requestId: string;
      readonly code?: ProcessErrorCode;
    }
  | { readonly type: "rate_limited"; readonly retryAt: number }
  | { readonly type: "retry" }
  | { readonly type: "edit" }
  | { readonly type: "compare" }
  | { readonly type: "back_to_edit" }
  | { readonly type: "set_background"; readonly background: Background }
  | { readonly type: "set_transform"; readonly transform: Transform }
  | { readonly type: "undo" }
  | { readonly type: "redo" }
  | { readonly type: "open_export" }
  | { readonly type: "export_progress"; readonly progress: number }
  | { readonly type: "export_succeeded" }
  | { readonly type: "export_cancelled" }
  | { readonly type: "request_new_image" }
  | { readonly type: "confirm_leave" }
  | { readonly type: "cancel_leave" }
  | { readonly type: "go_offline" }
  | { readonly type: "go_online" }
  | { readonly type: "reset" };

export class InvalidTransitionError extends Error {
  readonly from: WorkspaceState["status"];
  readonly event: WorkspaceEvent["type"];

  constructor(from: WorkspaceState["status"], event: WorkspaceEvent["type"]) {
    super(`Transición no permitida: "${event}" desde "${from}".`);
    this.name = "InvalidTransitionError";
    this.from = from;
    this.event = event;
  }
}

export function isOnlineState(state: WorkspaceState): state is OnlineState {
  return state.status !== "offline" && state.status !== "unsaved";
}

/** Desenvuelve las pausas transversales (`offline`/`unsaved`) para la UI. */
export function visibleState(state: WorkspaceState): OnlineState {
  if (state.status === "offline" || state.status === "unsaved") {
    return state.returnTo;
  }
  return state;
}

/** Hay cambios de composición sin descargar, incluso mientras está offline. */
export function hasUnsavedChanges(state: WorkspaceState): boolean {
  return isDirty(visibleState(state));
}

/** Estados desde los que se puede elegir un archivo nuevo sin perder trabajo. */
export function canSelectFile(state: WorkspaceState): boolean {
  return (
    state.status === "idle" ||
    state.status === "invalid" ||
    state.status === "ready" ||
    state.status === "error" ||
    state.status === "rateLimited" ||
    state.status === "exported"
  );
}

export function hasImage(
  state: WorkspaceState,
): state is Exclude<
  WorkspaceState,
  { status: "idle" | "validating" | "invalid" | "offline" | "unsaved" }
> {
  return (
    state.status !== "idle" &&
    state.status !== "validating" &&
    state.status !== "invalid" &&
    state.status !== "offline" &&
    state.status !== "unsaved"
  );
}

export function isDirty(state: WorkspaceState): boolean {
  return "dirty" in state && state.dirty;
}

export function currentImage(state: WorkspaceState): SourceImage | undefined {
  if (
    state.status === "idle" ||
    state.status === "validating" ||
    state.status === "invalid" ||
    state.status === "offline" ||
    state.status === "unsaved"
  ) {
    return undefined;
  }

  return state.image;
}

export function hasComposition(
  state: WorkspaceState,
): state is Extract<
  WorkspaceState,
  { status: "result" | "editing" | "comparing" | "exporting" | "exported" }
> {
  return (
    state.status === "result" ||
    state.status === "editing" ||
    state.status === "comparing" ||
    state.status === "exporting" ||
    state.status === "exported"
  );
}

export function currentComposition(state: WorkspaceState): CompositionDoc | undefined {
  if (!hasComposition(state)) {
    return undefined;
  }
  return { background: state.background, transform: state.transform };
}

export function canUndoHistory(state: WorkspaceState): boolean {
  return hasComposition(state) && canUndo(state.history);
}

export function canRedoHistory(state: WorkspaceState): boolean {
  return hasComposition(state) && canRedo(state.history);
}

function clampForImage(transform: Transform, image: SourceImage): Transform {
  return clampTransform(transform, createGeometry({ width: image.width, height: image.height }));
}

function fieldsFromDoc(
  image: SourceImage,
  doc: CompositionDoc,
  history: HistoryState<CompositionDoc>,
): WithComposition {
  return {
    image,
    background: doc.background,
    transform: doc.transform,
    history,
    dirty: !isInitialComposition(doc),
  };
}

const offlineDelegatedEvents: ReadonlySet<WorkspaceEvent["type"]> = new Set([
  "validation_ok",
  "validation_failed",
  "edit",
  "compare",
  "back_to_edit",
  "set_background",
  "set_transform",
  "undo",
  "redo",
  "open_export",
  "export_progress",
  "export_succeeded",
  "export_cancelled",
  "request_new_image",
]);

/**
 * Aplica un evento. Es total para eventos válidos y explícita para los inválidos:
 * nunca deja el estado en un limbo silencioso.
 *
 * Mientras está offline, los eventos locales de edición/exportación se
 * delegan en `returnTo` y se reenvuelven en `offline`; solo salir a `idle` o
 * abrir `unsaved` desenvuelve la pausa.
 */
export function transition(state: WorkspaceState, event: WorkspaceEvent): WorkspaceState {
  if (state.status === "offline" && offlineDelegatedEvents.has(event.type)) {
    try {
      const next = transition(state.returnTo, event);
      if (next.status === "idle" || next.status === "unsaved") {
        return next;
      }
      if (next.status === "offline") {
        return next;
      }
      return { status: "offline", returnTo: next };
    } catch (error) {
      if (error instanceof InvalidTransitionError) {
        throw new InvalidTransitionError("offline", event.type);
      }
      throw error;
    }
  }

  switch (event.type) {
    case "select_file": {
      if (canSelectFile(state)) {
        return { status: "validating", file: event.file };
      }
      break;
    }

    case "validation_ok": {
      if (state.status === "validating") {
        return { status: "ready", image: event.image };
      }
      break;
    }

    case "validation_failed": {
      if (state.status === "validating") {
        return { status: "invalid", file: state.file, reason: event.reason };
      }
      break;
    }

    case "start_processing": {
      if (state.status === "ready") {
        return {
          status: "processing",
          image: state.image,
          stage: "checking",
          longRunning: false,
        };
      }
      break;
    }

    case "processing_stage": {
      if (state.status === "processing") {
        return { ...state, stage: event.stage };
      }
      break;
    }

    case "processing_slow": {
      if (state.status === "processing") {
        return { ...state, longRunning: true };
      }
      break;
    }

    case "processing_succeeded": {
      if (state.status === "processing") {
        const doc = initialComposition();
        return {
          status: "result",
          image: state.image,
          background: doc.background,
          transform: doc.transform,
          history: createHistory(doc),
          dirty: false,
        };
      }
      break;
    }

    case "processing_cancelled": {
      if (state.status === "processing") {
        return { status: "ready", image: state.image };
      }
      break;
    }

    case "processing_failed": {
      if (state.status === "processing") {
        return {
          status: "error",
          image: state.image,
          error: { code: event.code ?? "processing_failed", requestId: event.requestId },
        };
      }
      break;
    }

    case "rate_limited": {
      if (state.status === "processing") {
        return { status: "rateLimited", image: state.image, retryAt: event.retryAt };
      }
      break;
    }

    case "retry": {
      if (state.status === "error" || state.status === "rateLimited") {
        return {
          status: "processing",
          image: state.image,
          stage: "checking",
          longRunning: false,
        };
      }
      break;
    }

    case "edit": {
      if (state.status === "result" || state.status === "exported") {
        return {
          status: "editing",
          image: state.image,
          background: state.background,
          transform: state.transform,
          history: state.history,
          dirty: state.dirty,
        };
      }
      break;
    }

    case "compare": {
      if (state.status === "result" || state.status === "editing") {
        return {
          status: "comparing",
          image: state.image,
          background: state.background,
          transform: state.transform,
          history: state.history,
          dirty: state.dirty,
        };
      }
      break;
    }

    case "back_to_edit": {
      if (state.status === "comparing") {
        return {
          status: "editing",
          image: state.image,
          background: state.background,
          transform: state.transform,
          history: state.history,
          dirty: state.dirty,
        };
      }
      break;
    }

    case "set_background": {
      if (state.status === "result" || state.status === "editing") {
        const nextDoc: CompositionDoc = {
          background: event.background,
          transform: state.transform,
        };
        const history = pushHistory(state.history, nextDoc, { equals: sameComposition });
        return {
          status: "editing",
          ...fieldsFromDoc(state.image, history.present, history),
        };
      }
      break;
    }

    case "set_transform": {
      if (state.status === "result" || state.status === "editing") {
        const nextDoc: CompositionDoc = {
          background: state.background,
          transform: clampForImage(event.transform, state.image),
        };
        const history = pushHistory(state.history, nextDoc, { equals: sameComposition });
        return {
          status: "editing",
          ...fieldsFromDoc(state.image, history.present, history),
        };
      }
      break;
    }

    case "undo": {
      if (
        (state.status === "result" || state.status === "editing" || state.status === "exported") &&
        canUndo(state.history)
      ) {
        const history = undoHistory(state.history);
        return {
          status: "editing",
          ...fieldsFromDoc(state.image, history.present, history),
        };
      }
      break;
    }

    case "redo": {
      if (
        (state.status === "result" || state.status === "editing" || state.status === "exported") &&
        canRedo(state.history)
      ) {
        const history = redoHistory(state.history);
        return {
          status: "editing",
          ...fieldsFromDoc(state.image, history.present, history),
        };
      }
      break;
    }

    case "open_export": {
      if (state.status === "result" || state.status === "editing" || state.status === "exported") {
        return {
          status: "exporting",
          image: state.image,
          background: state.background,
          transform: state.transform,
          history: state.history,
          dirty: state.dirty,
          progress: 0,
        };
      }
      break;
    }

    case "export_progress": {
      if (state.status === "exporting") {
        return {
          ...state,
          progress: Math.min(100, Math.max(0, Math.round(event.progress))),
        };
      }
      break;
    }

    case "export_succeeded": {
      if (state.status === "exporting") {
        return {
          status: "exported",
          image: state.image,
          background: state.background,
          transform: state.transform,
          history: state.history,
          dirty: false,
        };
      }
      break;
    }

    case "export_cancelled": {
      if (state.status === "exporting") {
        return {
          status: "editing",
          image: state.image,
          background: state.background,
          transform: state.transform,
          history: state.history,
          dirty: state.dirty,
        };
      }
      break;
    }

    case "request_new_image": {
      if (isDirty(state) && (state.status === "result" || state.status === "editing")) {
        return { status: "unsaved", returnTo: state };
      }
      if (state.status === "comparing") {
        if (state.dirty) {
          return {
            status: "unsaved",
            returnTo: {
              status: "editing",
              image: state.image,
              background: state.background,
              transform: state.transform,
              history: state.history,
              dirty: state.dirty,
            },
          };
        }
        return { status: "idle" };
      }
      if (state.status === "exported") {
        return state.dirty ? { status: "unsaved", returnTo: state } : { status: "idle" };
      }
      if (state.status === "result" || state.status === "editing") {
        return { status: "idle" };
      }
      if (
        state.status === "idle" ||
        state.status === "invalid" ||
        state.status === "ready" ||
        state.status === "error" ||
        state.status === "rateLimited"
      ) {
        return { status: "idle" };
      }
      break;
    }

    case "confirm_leave": {
      if (state.status === "unsaved") {
        return { status: "idle" };
      }
      break;
    }

    case "cancel_leave": {
      if (state.status === "unsaved") {
        return state.returnTo;
      }
      break;
    }

    case "go_offline": {
      if (isOnlineState(state)) {
        return { status: "offline", returnTo: state };
      }
      break;
    }

    case "go_online": {
      if (state.status === "offline") {
        return state.returnTo;
      }
      break;
    }

    case "reset": {
      return { status: "idle" };
    }
  }

  throw new InvalidTransitionError(state.status, event.type);
}

/** Utilidad para inicializar estados de test/UI con el documento por defecto. */
export function makeCompositionFields(
  input: {
    readonly background?: Background;
    readonly transform?: Transform;
  } = {},
): Pick<WithComposition, "background" | "transform" | "history" | "dirty"> {
  const doc: CompositionDoc = {
    background: input.background ?? transparentBackground,
    transform: input.transform ?? defaultTransform(),
  };
  const history = createHistory(doc);
  return {
    background: doc.background,
    transform: doc.transform,
    history,
    dirty: !isInitialComposition(doc),
  };
}
