import { describe, expect, it } from "vitest";
import {
  backgroundDrawRect,
  centerTransform,
  clampTransform,
  coverScale,
  coverTransform,
  createGeometry,
  fitScale,
  fitTransform,
  gradientEndpoints,
  offsetLimits,
  resetTransform,
  rotateTransform,
  setTransformOffset,
  setTransformScale,
  subjectPlacement,
  toggleFlipX,
} from "@/lib/composition/transform";
import type { Transform } from "@/lib/composition/model";

const geometry = createGeometry({ width: 800, height: 1000 });
const neutral: Transform = { scale: 1, x: 0, y: 0, rotation: 0, flipX: false };

describe("transform math", () => {
  it("creates geometry sanitizing invalid dimensions", () => {
    expect(createGeometry({ width: 0, height: -5 })).toEqual({
      canvas: { width: 800, height: 1000 },
      subject: { width: 1, height: 1 },
    });
  });

  it("computes fit and cover scales for landscape and portrait subjects", () => {
    const square = { width: 400, height: 400 };
    const canvas = { width: 800, height: 1000 };
    expect(fitScale(square, canvas)).toBeCloseTo(1.8);
    expect(fitScale(square, canvas, 2)).toBeCloseTo(2);
    expect(fitScale(square, canvas, -1)).toBeCloseTo(0);
    expect(fitScale({ width: 0, height: 0 }, canvas)).toBeCloseTo(720);
    expect(coverScale(square, canvas)).toBe(2.5);
    expect(coverScale({ width: 0, height: 0 }, canvas)).toBe(1000);
  });

  it("clamps scale, rotation and offsets with rotated bounding boxes", () => {
    const clamped = clampTransform(
      { scale: 99, x: 10, y: -10, rotation: 999, flipX: true },
      geometry,
    );
    expect(clamped.scale).toBe(3);
    expect(clamped.rotation).toBe(180);
    expect(clamped.flipX).toBe(true);
    expect(clamped.x).toBeCloseTo(offsetLimits(clamped, geometry).maxX);
    expect(clamped.y).toBeCloseTo(-offsetLimits(clamped, geometry).maxY);

    const fallback = clampTransform(
      {
        scale: Number.NaN,
        x: Number.NaN,
        y: Number.POSITIVE_INFINITY,
        rotation: Number.NaN,
        flipX: false,
      },
      geometry,
    );
    expect(fallback).toEqual(neutral);

    const small = clampTransform({ ...neutral, scale: 0.01 }, geometry);
    expect(small.scale).toBe(0.25);

    const limits = offsetLimits({ ...neutral, rotation: 45 }, geometry);
    expect(limits.maxX).toBeGreaterThan(0);
    expect(limits.maxY).toBeGreaterThan(0);
  });

  it("supports fit, cover, center, reset and incremental setters", () => {
    const moved: Transform = { scale: 2, x: 0.3, y: -0.2, rotation: 15, flipX: false };
    expect(fitTransform(moved, geometry)).toMatchObject({ scale: 1, x: 0, y: 0, rotation: 15 });
    expect(centerTransform(moved, geometry)).toMatchObject({ scale: 2, x: 0, y: 0 });
    expect(resetTransform(geometry)).toEqual(neutral);

    const covered = coverTransform(moved, geometry);
    expect(covered.scale).toBeCloseTo(coverScale(geometry.subject, geometry.canvas) / 0.9);
    expect(covered.x).toBe(0);
    expect(covered.y).toBe(0);

    expect(setTransformScale(neutral, 1.5, geometry).scale).toBe(1.5);
    expect(setTransformOffset(neutral, 0.1, -0.1, geometry)).toMatchObject({ x: 0.1, y: -0.1 });
    expect(rotateTransform(neutral, 30, geometry).rotation).toBe(30);
    expect(toggleFlipX(neutral, geometry).flipX).toBe(true);
  });

  it("places the subject relative to canvas center and scale", () => {
    const placement = subjectPlacement(geometry, {
      scale: 2,
      x: 0.25,
      y: -0.25,
      rotation: 45,
      flipX: true,
    });
    expect(placement.centerX).toBe(400 + 0.25 * 800);
    expect(placement.centerY).toBe(500 - 0.25 * 1000);
    expect(placement.width).toBeCloseTo(800 * 0.9 * 2);
    expect(placement.height).toBeCloseTo(1000 * 0.9 * 2);
    expect(placement.rotation).toBe(45);
    expect(placement.flipX).toBe(true);
  });

  it("computes background rects for cover and contain", () => {
    const source = { width: 400, height: 200 };
    const canvas = { width: 800, height: 1000 };

    const cover = backgroundDrawRect(source, canvas, "cover");
    expect(cover.scale).toBe(5);
    expect(cover).toMatchObject({ x: -600, y: 0, width: 2000, height: 1000 });

    const contain = backgroundDrawRect(source, canvas, "contain");
    expect(contain.scale).toBe(2);
    expect(contain).toMatchObject({ x: 0, y: 300, width: 800, height: 400 });

    expect(backgroundDrawRect({ width: 0, height: 0 }, canvas, "contain").scale).toBe(800);
  });

  it("computes linear gradient endpoints for cardinal angles", () => {
    const canvas = { width: 800, height: 1000 };
    expect(gradientEndpoints(canvas, 0)).toEqual({ x0: 400, y0: 1000, x1: 400, y1: 0 });
    const right = gradientEndpoints(canvas, 90);
    expect(right.x0).toBeCloseTo(0);
    expect(right.x1).toBeCloseTo(800);
    expect(right.y0).toBeCloseTo(500);
    expect(right.y1).toBeCloseTo(500);
  });
});
