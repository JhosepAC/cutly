import { describe, expect, it } from "vitest";
import {
  addGradientStop,
  clampAngle,
  clampPosition,
  gradientPresets,
  gradientToCss,
  MAX_GRADIENT_STOPS,
  presetGradient,
  removeGradientStop,
  sameGradient,
  sortGradientStops,
  updateGradientStop,
} from "@/lib/composition/gradient";
import type { GradientStop } from "@/lib/composition/model";

const stops: readonly GradientStop[] = [
  { color: "#000000", position: 0 },
  { color: "#ffffff", position: 100 },
];

describe("gradient helpers", () => {
  it("clamps angles and positions", () => {
    expect(clampAngle(360)).toBe(0);
    expect(clampAngle(-90)).toBe(270);
    expect(clampAngle(12.3456)).toBe(12.35);
    expect(clampAngle(Number.NaN)).toBe(0);
    expect(clampAngle(Number.POSITIVE_INFINITY)).toBe(0);

    expect(clampPosition(150)).toBe(100);
    expect(clampPosition(-10)).toBe(0);
    expect(clampPosition(12.345)).toBe(12.35);
    expect(clampPosition(Number.NaN)).toBe(0);
  });

  it("sorts stops and builds CSS", () => {
    const sorted = sortGradientStops([
      { color: "#ffffff", position: 100 },
      { color: "#000000", position: 0 },
      { color: "#888888", position: 50 },
    ]);
    expect(sorted.map((stop) => stop.position)).toEqual([0, 50, 100]);
    expect(gradientToCss(stops, 135)).toBe("linear-gradient(135deg, #000000 0%, #ffffff 100%)");
    expect(gradientToCss(sorted, 0)).toContain("#888888 50%");
  });

  it("compares gradients structurally", () => {
    expect(sameGradient({ stops, angle: 90 }, { stops: [...stops], angle: 90 })).toBe(true);
    expect(sameGradient({ stops, angle: 90 }, { stops, angle: 45 })).toBe(false);
    expect(sameGradient({ stops, angle: 90 }, { stops: [stops[0]!], angle: 90 })).toBe(false);
    expect(
      sameGradient(
        { stops, angle: 90 },
        { stops: [{ color: "#111111", position: 0 }, stops[1]!], angle: 90 },
      ),
    ).toBe(false);
    expect(
      sameGradient(
        { stops, angle: 90 },
        { stops: [stops[0]!, { color: "#ffffff", position: 80 }], angle: 90 },
      ),
    ).toBe(false);
  });

  it("updates stops by index and clamps positions", () => {
    const updated = updateGradientStop(stops, 0, { color: "#ff0000" });
    expect(updated[0]).toEqual({ color: "#ff0000", position: 0 });
    expect(updated[1]).toBe(stops[1]);

    const moved = updateGradientStop(stops, 1, { position: 250 });
    expect(moved[1]).toEqual({ color: "#ffffff", position: 100 });
    expect(updateGradientStop(stops, 9, { color: "#000000" })).toEqual(stops);
  });

  it("adds stops between the first and last color and caps at three", () => {
    const added = addGradientStop(stops);
    expect(added).toHaveLength(3);
    expect(added[1]).toEqual({ color: "#808080", position: 50 });

    const full = addGradientStop(added);
    expect(full).toBe(added);
    expect(addGradientStop(added).length).toBe(MAX_GRADIENT_STOPS);

    const empty = addGradientStop([]);
    expect(empty).toEqual([]);
  });

  it("removes only middle stops when there are more than two", () => {
    const three = [
      { color: "#000000", position: 0 },
      { color: "#777777", position: 50 },
      { color: "#ffffff", position: 100 },
    ];
    expect(removeGradientStop(three, 1)).toEqual([three[0], three[2]]);
    expect(removeGradientStop(stops, 0)).toBe(stops);
    expect(removeGradientStop(three, -1)).toBe(three);
    expect(removeGradientStop(three, 9)).toBe(three);
  });

  it("materializes presets as copies", () => {
    const preset = gradientPresets[0]!;
    const materialized = presetGradient(preset);
    expect(materialized).toEqual({
      kind: "gradient",
      stops: preset.stops,
      angle: preset.angle,
    });
    expect(materialized.stops[0]).not.toBe(preset.stops[0]);
  });
});
