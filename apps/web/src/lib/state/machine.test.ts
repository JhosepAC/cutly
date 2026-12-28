import { describe, expect, it } from "vitest";
import {
  canSelectFile,
  currentImage,
  hasImage,
  hasUnsavedChanges,
  InvalidTransitionError,
  isDirty,
  isOnlineState,
  makeCompositionFields,
  processingStages,
  stageIndex,
  stageLabels,
  transition,
  visibleState,
  type PendingImage,
  type WorkspaceState,
} from "@/lib/state/machine";
import { makeSourceImage } from "@/test-support/images";

const image = makeSourceImage({ name: "retrato.jpg", type: "image/jpeg" });
const pending: PendingImage = { name: "retrato.jpg", bytes: 3_400_000 };
const otherPending: PendingImage = { name: "otra.png", bytes: 4096 };

const composition = {
  image,
  ...makeCompositionFields({ background: { kind: "transparent" } }),
};

const idle: WorkspaceState = { status: "idle" };
const validating: WorkspaceState = { status: "validating", file: pending };
const invalid: WorkspaceState = { status: "invalid", file: pending, reason: "format" };
const ready: WorkspaceState = { status: "ready", image };
const processing: WorkspaceState = {
  status: "processing",
  image,
  stage: "checking",
  longRunning: false,
};
const result: WorkspaceState = { status: "result", ...composition };
const editing: WorkspaceState = { status: "editing", ...composition };
const comparing: WorkspaceState = { status: "comparing", ...composition };
const exporting: WorkspaceState = { status: "exporting", ...composition, progress: 20 };
const exported: WorkspaceState = { status: "exported", ...composition };
const error: WorkspaceState = {
  status: "error",
  image,
  error: { code: "processing_failed", requestId: "req_1" },
};
const rateLimited: WorkspaceState = { status: "rateLimited", image, retryAt: 1000 };
const offline: WorkspaceState = { status: "offline", returnTo: result };
const unsaved: WorkspaceState = { status: "unsaved", returnTo: editing };

describe("transition", () => {
  it("starts validation from the states that can choose a file", () => {
    for (const from of [idle, invalid, ready, error, rateLimited, exported]) {
      expect(transition(from, { type: "select_file", file: otherPending })).toEqual({
        status: "validating",
        file: otherPending,
      });
    }
  });

  it("blocks selecting a file while a process or composition is active", () => {
    for (const from of [validating, processing, result, editing, comparing, exporting]) {
      expect(() => transition(from, { type: "select_file", file: otherPending })).toThrow(
        InvalidTransitionError,
      );
    }
  });

  it("validates and rejects files, preserving the pending file", () => {
    expect(transition(validating, { type: "validation_ok", image })).toEqual({
      status: "ready",
      image,
    });
    expect(transition(validating, { type: "validation_failed", reason: "size" })).toEqual({
      status: "invalid",
      file: pending,
      reason: "size",
    });
  });

  it("only accepts validation results while validating", () => {
    expect(() => transition(ready, { type: "validation_ok", image })).toThrow(
      InvalidTransitionError,
    );
    expect(() => transition(ready, { type: "validation_failed", reason: "size" })).toThrow(
      InvalidTransitionError,
    );
  });

  it("starts processing only from ready", () => {
    expect(transition(ready, { type: "start_processing" })).toEqual({
      status: "processing",
      image,
      stage: "checking",
      longRunning: false,
    });
    expect(() => transition(result, { type: "start_processing" })).toThrow(InvalidTransitionError);
  });

  it("advances stages and marks a slow process", () => {
    const advancing = transition(processing, { type: "processing_stage", stage: "uploading" });
    expect(advancing).toMatchObject({ status: "processing", stage: "uploading" });

    expect(transition(advancing, { type: "processing_slow" })).toMatchObject({ longRunning: true });
  });

  it("finishes processing with transparent background and empty history", () => {
    const next = transition(processing, { type: "processing_succeeded" });
    expect(next).toMatchObject({
      status: "result",
      image,
      background: { kind: "transparent" },
      transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: false },
      history: { past: [], future: [] },
      dirty: false,
    });
  });

  it("cancels processing back to ready", () => {
    expect(transition(processing, { type: "processing_cancelled" })).toEqual({
      status: "ready",
      image,
    });
  });

  it("captures processing errors and rate limits", () => {
    expect(transition(processing, { type: "processing_failed", requestId: "req_1" })).toEqual({
      status: "error",
      image,
      error: { code: "processing_failed", requestId: "req_1" },
    });
    for (const code of ["processing_failed", "timeout", "server_error", "network"] as const) {
      expect(
        transition(processing, { type: "processing_failed", code, requestId: `req_${code}` }),
      ).toEqual({
        status: "error",
        image,
        error: { code, requestId: `req_${code}` },
      });
    }
    expect(transition(processing, { type: "rate_limited", retryAt: 1234 })).toEqual({
      status: "rateLimited",
      image,
      retryAt: 1234,
    });
  });

  it("retries from error and rate limit", () => {
    for (const from of [error, rateLimited]) {
      expect(transition(from, { type: "retry" })).toMatchObject({
        status: "processing",
        stage: "checking",
        longRunning: false,
      });
    }
    expect(() => transition(ready, { type: "retry" })).toThrow(InvalidTransitionError);
  });

  it("edits from result or exported", () => {
    expect(transition(result, { type: "edit" })).toMatchObject({ status: "editing" });
    expect(transition(exported, { type: "edit" })).toMatchObject({ status: "editing" });
  });

  it("compares only from result or editing and comes back", () => {
    expect(transition(result, { type: "compare" })).toMatchObject({ status: "comparing" });
    expect(transition(editing, { type: "compare" })).toMatchObject({ status: "comparing" });
    expect(transition(comparing, { type: "back_to_edit" })).toMatchObject({ status: "editing" });
    expect(() => transition(processing, { type: "compare" })).toThrow(InvalidTransitionError);
  });

  it("applies a background and marks the composition dirty", () => {
    const background = { kind: "color", value: "#c6f24e" } as const;
    const next = transition(result, { type: "set_background", background });
    expect(next).toMatchObject({
      status: "editing",
      image,
      background,
      dirty: true,
    });
    expect(next.status === "editing" ? next.history.past.length : 0).toBe(1);
    expect(transition(editing, { type: "set_background", background })).toMatchObject({
      status: "editing",
      dirty: true,
    });
  });

  it("updates transforms with clamping and supports undo/redo", () => {
    const edited = transition(result, {
      type: "set_transform",
      transform: { scale: 99, x: 5, y: -5, rotation: 400, flipX: true },
    });
    expect(edited).toMatchObject({
      status: "editing",
      transform: { scale: 3, rotation: 180, flipX: true },
      dirty: true,
    });
    expect(edited.status === "editing" ? Number.isFinite(edited.transform.x) : false).toBe(true);
    expect(edited.status === "editing" ? Number.isFinite(edited.transform.y) : false).toBe(true);

    const withBg = transition(edited, {
      type: "set_background",
      background: { kind: "color", value: "#141b23" },
    });
    expect(withBg.status === "editing" ? withBg.history.past.length : 0).toBe(2);

    const undone = transition(withBg, { type: "undo" });
    expect(undone).toMatchObject({
      status: "editing",
      background: { kind: "transparent" },
      transform: { scale: 3, rotation: 180, flipX: true },
    });
    const redone = transition(undone, { type: "redo" });
    expect(redone).toMatchObject({
      status: "editing",
      background: { kind: "color", value: "#141b23" },
    });
    const undoneAgain = transition(redone, { type: "undo" });
    const backToStart = transition(undoneAgain, { type: "undo" });
    expect(backToStart).toMatchObject({
      status: "editing",
      background: { kind: "transparent" },
      transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: false },
      dirty: false,
    });
    expect(() => transition(backToStart, { type: "undo" })).toThrow(InvalidTransitionError);
  });

  it("exports from result, editing or exported", () => {
    for (const from of [result, editing, exported]) {
      expect(transition(from, { type: "open_export" })).toMatchObject({
        status: "exporting",
        progress: 0,
      });
    }
    expect(() => transition(processing, { type: "open_export" })).toThrow(InvalidTransitionError);
  });

  it("clamps progress and finishes export", () => {
    expect(transition(exporting, { type: "export_progress", progress: 240 })).toMatchObject({
      progress: 100,
    });
    expect(transition(exporting, { type: "export_progress", progress: -20 })).toMatchObject({
      progress: 0,
    });
    expect(transition(exporting, { type: "export_succeeded" })).toEqual({
      status: "exported",
      ...composition,
      dirty: false,
    });
  });

  it("cancels an export back to editing", () => {
    expect(transition(exporting, { type: "export_cancelled" })).toMatchObject({
      status: "editing",
    });
  });

  it("requests a new image without prompting when nothing is dirty", () => {
    for (const from of [
      idle,
      invalid,
      ready,
      error,
      rateLimited,
      result,
      editing,
      comparing,
      exported,
    ]) {
      expect(transition(from, { type: "request_new_image" })).toEqual({ status: "idle" });
    }
  });

  it("opens the unsaved dialog when leaving a dirty composition", () => {
    const dirtyEditing: WorkspaceState = { status: "editing", ...composition, dirty: true };
    const dirtyComparing: WorkspaceState = { ...comparing, dirty: true };

    expect(transition(dirtyEditing, { type: "request_new_image" })).toEqual({
      status: "unsaved",
      returnTo: dirtyEditing,
    });
    expect(transition(dirtyComparing, { type: "request_new_image" })).toMatchObject({
      status: "unsaved",
      returnTo: { status: "editing" },
    });
  });

  it("confirms or cancels leaving without downloading", () => {
    expect(transition(unsaved, { type: "confirm_leave" })).toEqual({ status: "idle" });
    expect(transition(unsaved, { type: "cancel_leave" })).toBe(editing);
  });

  it("pauses with offline and restores the previous state", () => {
    expect(transition(result, { type: "go_offline" })).toEqual({
      status: "offline",
      returnTo: result,
    });
    expect(transition(processing, { type: "go_offline" })).toEqual({
      status: "offline",
      returnTo: processing,
    });
    expect(transition(offline, { type: "go_online" })).toBe(result);
    expect(() => transition(idle, { type: "go_online" })).toThrow(InvalidTransitionError);
  });

  it("blocks new image while processing and export", () => {
    for (const from of [validating, processing, exporting]) {
      expect(() => transition(from, { type: "request_new_image" })).toThrow(InvalidTransitionError);
    }
  });

  it("resets from any state", () => {
    for (const from of [processing, editing, exporting, error, offline, unsaved]) {
      expect(transition(from, { type: "reset" })).toEqual({ status: "idle" });
    }
  });

  it("exposes the offending state and event on invalid transitions", () => {
    try {
      transition(processing, { type: "edit" });
      expect.unreachable();
    } catch (cause) {
      expect(cause).toBeInstanceOf(InvalidTransitionError);
      const invalidError = cause as InvalidTransitionError;
      expect(invalidError.from).toBe("processing");
      expect(invalidError.event).toBe("edit");
      expect(invalidError.message).toContain("processing");
    }
  });

  describe("offline delegation", () => {
    it("delegates local editing and export events while keeping the offline pause", () => {
      expect(transition(offline, { type: "edit" })).toMatchObject({
        status: "offline",
        returnTo: { status: "editing", image },
      });
      expect(transition(offline, { type: "compare" })).toMatchObject({
        status: "offline",
        returnTo: { status: "comparing", image },
      });

      const background = { kind: "color", value: "#c6f24e" } as const;
      const edited = transition(offline, { type: "set_background", background });
      expect(edited).toMatchObject({
        status: "offline",
        returnTo: { status: "editing", background, dirty: true },
      });
      if (edited.status !== "offline" || edited.returnTo.status !== "editing") {
        expect.unreachable();
      }
      expect(edited.returnTo.history.past).toHaveLength(1);

      const offlineExporting: WorkspaceState = {
        status: "offline",
        returnTo: { status: "exporting", ...composition, progress: 0 },
      };
      expect(transition(offlineExporting, { type: "export_progress", progress: 55 })).toMatchObject(
        {
          status: "offline",
          returnTo: { status: "exporting", progress: 55 },
        },
      );
      expect(transition(offlineExporting, { type: "export_cancelled" })).toMatchObject({
        status: "offline",
        returnTo: { status: "editing" },
      });
      expect(transition(offlineExporting, { type: "export_succeeded" })).toMatchObject({
        status: "offline",
        returnTo: { status: "exported", dirty: false },
      });
    });

    it("delegates validation and leaving a composition", () => {
      const offlineValidating: WorkspaceState = {
        status: "offline",
        returnTo: { status: "validating", file: pending },
      };
      expect(transition(offlineValidating, { type: "validation_ok", image })).toEqual({
        status: "offline",
        returnTo: { status: "ready", image },
      });
      expect(
        transition(offlineValidating, { type: "validation_failed", reason: "format" }),
      ).toEqual({
        status: "offline",
        returnTo: { status: "invalid", file: pending, reason: "format" },
      });

      expect(transition(offline, { type: "request_new_image" })).toEqual({ status: "idle" });

      const dirtyOffline: WorkspaceState = {
        status: "offline",
        returnTo: { status: "editing", ...composition, dirty: true },
      };
      expect(transition(dirtyOffline, { type: "request_new_image" })).toEqual({
        status: "unsaved",
        returnTo: dirtyOffline.returnTo,
      });
    });

    it("rejects events that must wait for a connection, keeping offline as the origin", () => {
      for (const event of [
        { type: "select_file", file: otherPending },
        { type: "start_processing" },
        { type: "processing_failed", requestId: "req_1" },
        { type: "retry" },
        { type: "confirm_leave" },
        { type: "go_offline" },
      ] as const) {
        try {
          transition(offline, event);
          expect.unreachable();
        } catch (cause) {
          expect(cause).toBeInstanceOf(InvalidTransitionError);
          expect((cause as InvalidTransitionError).from).toBe("offline");
          expect((cause as InvalidTransitionError).event).toBe(event.type);
        }
      }
    });
  });
});

describe("state helpers", () => {
  it("knows which states are online", () => {
    expect(isOnlineState(result)).toBe(true);
    expect(isOnlineState(offline)).toBe(false);
    expect(isOnlineState(unsaved)).toBe(false);
  });

  it("knows which states can select a new file", () => {
    for (const from of [idle, invalid, ready, error, rateLimited, exported]) {
      expect(canSelectFile(from)).toBe(true);
    }
    for (const from of [validating, processing, result, editing, comparing, exporting]) {
      expect(canSelectFile(from)).toBe(false);
    }
  });

  it("knows whether there is a normalized image", () => {
    expect(hasImage(idle)).toBe(false);
    expect(hasImage(validating)).toBe(false);
    expect(hasImage(invalid)).toBe(false);
    expect(hasImage(result)).toBe(true);
    expect(hasImage(offline)).toBe(false);
  });

  it("reads dirty and the current image", () => {
    expect(isDirty({ ...editing, dirty: true })).toBe(true);
    expect(isDirty(ready)).toBe(false);
    expect(currentImage(result)).toBe(image);
    expect(currentImage(validating)).toBeUndefined();
    expect(currentImage(idle)).toBeUndefined();
  });

  it("keeps the five processing stages in order", () => {
    expect(processingStages).toEqual(["checking", "uploading", "removing", "refining", "done"]);
    expect(processingStages.map(stageIndex)).toEqual([0, 1, 2, 3, 4]);
    expect(processingStages.map((stage) => stageLabels[stage])).toEqual([
      "Comprobando imagen",
      "Subiendo la copia",
      "Quitando el fondo",
      "Refinando bordes",
      "Listo",
    ]);
  });

  it("unwraps visible states and reads unsaved changes through offline and unsaved", () => {
    expect(visibleState(result)).toBe(result);
    expect(visibleState(offline)).toBe(result);
    expect(visibleState(unsaved)).toBe(editing);

    expect(hasUnsavedChanges(result)).toBe(false);
    expect(hasUnsavedChanges({ status: "editing", ...composition, dirty: true })).toBe(true);
    expect(
      hasUnsavedChanges({
        status: "unsaved",
        returnTo: { status: "editing", ...composition, dirty: true },
      }),
    ).toBe(true);
    expect(
      hasUnsavedChanges({
        status: "offline",
        returnTo: { status: "exported", ...composition, dirty: true },
      }),
    ).toBe(true);
    expect(
      hasUnsavedChanges({
        status: "offline",
        returnTo: { status: "exported", ...composition, dirty: false },
      }),
    ).toBe(false);
    expect(hasUnsavedChanges(ready)).toBe(false);
  });
});
