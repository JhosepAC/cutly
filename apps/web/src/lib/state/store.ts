"use client";

import { useSyncExternalStore } from "react";
import {
  InvalidTransitionError,
  transition,
  type WorkspaceEvent,
  type WorkspaceState,
} from "@/lib/state/machine";

export interface WorkspaceSnapshot {
  readonly state: WorkspaceState;
  /** Cambia en cada transición aceptada; útil para efectos y anuncios. */
  readonly revision: number;
  /** Última transición rechazada, para depuración y para la demo. */
  readonly lastRejected: { readonly event: WorkspaceEvent["type"]; readonly from: string } | null;
}

export interface WorkspaceStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): WorkspaceSnapshot;
  dispatch(event: WorkspaceEvent): boolean;
  reset(): void;
}

export function createWorkspaceStore(
  initialState: WorkspaceState = { status: "idle" },
): WorkspaceStore {
  let snapshot: WorkspaceSnapshot = {
    state: initialState,
    revision: 0,
    lastRejected: null,
  };
  const listeners = new Set<() => void>();

  function emit(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return snapshot;
    },
    dispatch(event) {
      try {
        const next = transition(snapshot.state, event);
        snapshot = { state: next, revision: snapshot.revision + 1, lastRejected: null };
        emit();
        return true;
      } catch (error) {
        if (error instanceof InvalidTransitionError) {
          snapshot = {
            ...snapshot,
            lastRejected: { event: error.event, from: error.from },
          };
          emit();
          return false;
        }
        throw error;
      }
    },
    reset() {
      snapshot = { state: { status: "idle" }, revision: snapshot.revision + 1, lastRejected: null };
      emit();
    },
  };
}

/**
 * Store de la demo. En F06+ se sustituirá por un provider si conviven varios
 * workspaces, pero la máquina ya es independiente del singleton.
 */
export const workspaceStore = createWorkspaceStore();

export function useWorkspace(): WorkspaceSnapshot {
  return useSyncExternalStore(
    workspaceStore.subscribe,
    workspaceStore.getSnapshot,
    workspaceStore.getSnapshot,
  );
}
