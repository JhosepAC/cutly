import { describe, expect, it, vi } from "vitest";
import { createWorkspaceStore } from "@/lib/state/store";

describe("createWorkspaceStore", () => {
  it("starts idle and increments the revision on valid events", () => {
    const store = createWorkspaceStore();
    expect(store.getSnapshot()).toMatchObject({ state: { status: "idle" }, revision: 0 });

    expect(store.dispatch({ type: "reset" })).toBe(true);
    expect(store.getSnapshot().revision).toBe(1);
    expect(store.getSnapshot().lastRejected).toBeNull();
  });

  it("notifies subscribers and stops after unsubscribe", () => {
    const store = createWorkspaceStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.dispatch({ type: "reset" });
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.dispatch({ type: "reset" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("records rejected transitions without changing the state", () => {
    const store = createWorkspaceStore();
    const listener = vi.fn();
    store.subscribe(listener);

    expect(store.dispatch({ type: "processing_succeeded" })).toBe(false);
    expect(store.getSnapshot().state).toEqual({ status: "idle" });
    expect(store.getSnapshot().lastRejected).toEqual({
      event: "processing_succeeded",
      from: "idle",
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("clears the last rejection after a valid transition", () => {
    const store = createWorkspaceStore();
    store.dispatch({ type: "edit" });
    expect(store.getSnapshot().lastRejected).not.toBeNull();

    store.dispatch({ type: "reset" });
    expect(store.getSnapshot().lastRejected).toBeNull();
  });

  it("resets to idle and notifies", () => {
    const store = createWorkspaceStore({
      status: "ready",
      image: {
        id: "img",
        name: "a.jpg",
        width: 10,
        height: 10,
        bytes: 10,
        type: "image/jpeg",
      },
    });
    const listener = vi.fn();
    store.subscribe(listener);

    store.reset();

    expect(store.getSnapshot().state).toEqual({ status: "idle" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
