import { describe, expect, it } from "vitest";
import {
  canRedo,
  canUndo,
  collectAiBackgroundIds,
  collectUploadIds,
  createHistory,
  MAX_HISTORY_STEPS,
  pushHistory,
  redoHistory,
  undoHistory,
} from "@/lib/composition/history";
import { initialComposition, type CompositionDoc } from "@/lib/composition/model";

const same = (a: number, b: number) => a === b;

describe("composition history", () => {
  it("starts empty and only undoes/redoes what exists", () => {
    const history = createHistory(0);
    expect(history).toEqual({ past: [], present: 0, future: [] });
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
    expect(undoHistory(history)).toBe(history);
    expect(redoHistory(history)).toBe(history);
  });

  it("pushes, skips no-op states and clears the future", () => {
    let history = createHistory(0);
    history = pushHistory(history, 1, { equals: same });
    expect(history).toEqual({ past: [0], present: 1, future: [] });

    const unchanged = pushHistory(history, 1, { equals: same });
    expect(unchanged).toBe(history);

    history = undoHistory(history);
    expect(history).toEqual({ past: [], present: 0, future: [1] });
    expect(canRedo(history)).toBe(true);
    expect(redoHistory(history)).toEqual({ past: [0], present: 1, future: [] });

    const branched = pushHistory(undoHistory(pushHistory(createHistory(0), 1)), 2);
    expect(branched).toEqual({ past: [0], present: 2, future: [] });
  });

  it("trims the past to the configured limit", () => {
    let history = createHistory(0);
    for (let value = 1; value <= MAX_HISTORY_STEPS + 5; value += 1) {
      history = pushHistory(history, value);
    }
    expect(history.past).toHaveLength(MAX_HISTORY_STEPS);
    expect(history.present).toBe(MAX_HISTORY_STEPS + 5);
    expect(history.past[0]).toBe(5);
    expect(history.past.at(-1)).toBe(MAX_HISTORY_STEPS + 4);

    const tiny = pushHistory(pushHistory(createHistory(0), 1, { limit: 1 }), 2, { limit: 1 });
    expect(tiny.past).toEqual([1]);

    const zeroLimit = pushHistory(createHistory(0), 1, { limit: 0 });
    expect(zeroLimit.past).toEqual([0]);
  });

  it("undoes and redoes across multiple steps", () => {
    let history = createHistory("a");
    history = pushHistory(history, "b");
    history = pushHistory(history, "c");
    history = undoHistory(history);
    expect(history.present).toBe("b");
    expect(history.future).toEqual(["c"]);
    history = undoHistory(history);
    expect(history.present).toBe("a");
    history = redoHistory(history);
    expect(history.present).toBe("b");
    expect(history.past).toEqual(["a"]);
    expect(redoHistory(redoHistory(history)).present).toBe("c");
  });

  it("collects upload ids referenced by any point in history", () => {
    const doc = (background: CompositionDoc["background"]): CompositionDoc => ({
      background,
      transform: initialComposition().transform,
    });
    let history = createHistory(doc({ kind: "upload", id: "u1", name: "a.png", fit: "cover" }));
    history = pushHistory(history, doc({ kind: "color", value: "#000000" }));
    history = pushHistory(
      history,
      doc({ kind: "upload", id: "u2", name: "b.png", fit: "contain" }),
    );
    history = undoHistory(history);
    history = pushHistory(history, doc({ kind: "upload", id: "u3", name: "c.png", fit: "cover" }));
    expect([...collectUploadIds(history)].sort()).toEqual(["u1", "u3"]);
  });

  it("collects generated AI background ids across the history", () => {
    const doc = (background: CompositionDoc["background"]): CompositionDoc => ({
      background,
      transform: initialComposition().transform,
    });
    let history = createHistory(doc({ kind: "ai", id: "ai_1", prompt: "estudio" }));
    history = pushHistory(history, doc({ kind: "ai", prompt: "ejemplo sin id" }));
    history = pushHistory(history, doc({ kind: "ai", id: "ai_2", prompt: "oficina" }));
    history = undoHistory(history);
    // ai_1 queda en presente y ai_2 en el futuro: ambos siguen referenciados.
    expect([...collectAiBackgroundIds(history)].sort()).toEqual(["ai_1", "ai_2"]);
    history = pushHistory(history, doc({ kind: "color", value: "#000000" }));
    expect([...collectAiBackgroundIds(history)].sort()).toEqual(["ai_1"]);

    const withoutAi = createHistory(doc({ kind: "color", value: "#ffffff" }));
    expect([...collectAiBackgroundIds(withoutAi)]).toEqual([]);
  });
});
