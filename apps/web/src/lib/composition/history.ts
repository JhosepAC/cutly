import type { CompositionDoc, HistoryState } from "@/lib/composition/model";

/** Pasos de historial disponibles como mínimo (20 estados anteriores). */
export const MAX_HISTORY_STEPS = 20;

export function createHistory<T>(present: T): HistoryState<T> {
  return { past: [], present, future: [] };
}

export function canUndo<T>(history: HistoryState<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: HistoryState<T>): boolean {
  return history.future.length > 0;
}

/**
 * Registra un nuevo estado presente. Si es igual al actual no duplica pasos.
 * El pasado se recorta por la izquierda para no crecer sin límite.
 */
export function pushHistory<T>(
  history: HistoryState<T>,
  next: T,
  options: {
    readonly limit?: number;
    readonly equals?: (a: T, b: T) => boolean;
  } = {},
): HistoryState<T> {
  const equals = options.equals;
  if (equals && equals(history.present, next)) {
    return history;
  }
  const limit = Math.max(1, options.limit ?? MAX_HISTORY_STEPS);
  const past = [...history.past, history.present];
  while (past.length > limit) {
    past.shift();
  }
  return { past, present: next, future: [] };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (!canUndo(history)) {
    return history;
  }
  const previous = history.past[history.past.length - 1] as T;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (!canRedo(history)) {
    return history;
  }
  const next = history.future[0] as T;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

/** Ids de fondos propios referenciados por cualquier punto del historial. */
export function collectUploadIds(history: HistoryState<CompositionDoc>): ReadonlySet<string> {
  const ids = new Set<string>();
  const docs = [...history.past, history.present, ...history.future];
  for (const doc of docs) {
    if (doc.background.kind === "upload") {
      ids.add(doc.background.id);
    }
  }
  return ids;
}

/** Ids de fondos generados por IA referenciados por cualquier punto del historial. */
export function collectAiBackgroundIds(history: HistoryState<CompositionDoc>): ReadonlySet<string> {
  const ids = new Set<string>();
  const docs = [...history.past, history.present, ...history.future];
  for (const doc of docs) {
    if (doc.background.kind === "ai" && doc.background.id) {
      ids.add(doc.background.id);
    }
  }
  return ids;
}
