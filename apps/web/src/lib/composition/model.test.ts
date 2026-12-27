import { describe, expect, it } from "vitest";
import {
  defaultTransform,
  initialComposition,
  isInitialComposition,
  sameBackground,
  sameComposition,
  sameTransform,
  type Background,
} from "@/lib/composition/model";

describe("composition model", () => {
  it("compares AI backgrounds by prompt, id and normalized fit", () => {
    const base: Background = { kind: "ai", id: "ai_1", prompt: "estudio", fit: "cover" };
    expect(sameBackground(base, { kind: "ai", id: "ai_1", prompt: "estudio" })).toBe(true);
    expect(sameBackground(base, { ...base, fit: "contain" })).toBe(false);
    expect(sameBackground(base, { ...base, id: "ai_2" })).toBe(false);
    expect(sameBackground(base, { ...base, prompt: "oficina" })).toBe(false);
    expect(sameBackground(base, { kind: "transparent" })).toBe(false);

    const exampleA: Background = { kind: "ai", prompt: "estudio" };
    const exampleB: Background = { kind: "ai", prompt: "estudio", fit: "cover" };
    expect(sameBackground(exampleA, exampleB)).toBe(true);
  });

  it("compares the other background kinds structurally", () => {
    expect(sameBackground({ kind: "transparent" }, { kind: "transparent" })).toBe(true);
    expect(
      sameBackground({ kind: "color", value: "#000000" }, { kind: "color", value: "#ffffff" }),
    ).toBe(false);
    expect(
      sameBackground(
        { kind: "gradient", stops: [{ color: "#000000", position: 0 }], angle: 45 },
        { kind: "gradient", stops: [{ color: "#000000", position: 0 }], angle: 45 },
      ),
    ).toBe(true);
    expect(
      sameBackground(
        { kind: "library", id: "paper", fit: "cover" },
        { kind: "library", id: "paper", fit: "contain" },
      ),
    ).toBe(false);
    expect(
      sameBackground(
        { kind: "upload", id: "u1", name: "a.png", fit: "cover" },
        { kind: "upload", id: "u1", name: "b.png", fit: "cover" },
      ),
    ).toBe(false);
  });

  it("detects the initial composition and compares transforms", () => {
    const transform = defaultTransform();
    expect(sameTransform(transform, { ...transform })).toBe(true);
    expect(sameTransform(transform, { ...transform, flipX: true })).toBe(false);
    expect(
      sameComposition(initialComposition(), {
        background: { kind: "transparent" },
        transform: defaultTransform(),
      }),
    ).toBe(true);
    expect(isInitialComposition(initialComposition())).toBe(true);
    expect(
      isInitialComposition({
        background: { kind: "ai", prompt: "estudio" },
        transform: defaultTransform(),
      }),
    ).toBe(false);
  });
});
