import { describe, expect, it } from "vitest";
import { refineRgbaGuided } from "@/lib/export/refinement";

const FIXTURE_WIDTH = 96;
const FIXTURE_HEIGHT = 98;

/**
 * Fixture sintética inspirada en un borde con hebras: el guía (luminancia)
 * tiene detalle fino que la máscara escalada desde 2048 ha perdido. El alpha
 * de entrada es una versión desenfocada del ground truth.
 */
function strandFixture() {
  const groundTruth = new Float32Array(FIXTURE_WIDTH * FIXTURE_HEIGHT);
  for (let y = 0; y < FIXTURE_HEIGHT; y += 1) {
    for (let x = 0; x < FIXTURE_WIDTH; x += 1) {
      const index = y * FIXTURE_WIDTH + x;
      if (x < 40) {
        groundTruth[index] = 1;
      } else if (x >= 58) {
        groundTruth[index] = 0;
      } else {
        groundTruth[index] = (x + Math.floor(y / 2)) % 5 < 2 ? 1 : 0;
      }
    }
  }

  const blurred = new Float32Array(FIXTURE_WIDTH * FIXTURE_HEIGHT);
  const radius = 3;
  for (let y = 0; y < FIXTURE_HEIGHT; y += 1) {
    for (let x = 0; x < FIXTURE_WIDTH; x += 1) {
      let sum = 0;
      let count = 0;
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const nx = Math.min(FIXTURE_WIDTH - 1, Math.max(0, x + dx));
          const ny = Math.min(FIXTURE_HEIGHT - 1, Math.max(0, y + dy));
          sum += groundTruth[ny * FIXTURE_WIDTH + nx] ?? 0;
          count += 1;
        }
      }
      blurred[y * FIXTURE_WIDTH + x] = sum / count;
    }
  }

  const makeData = (): Uint8ClampedArray => {
    const data = new Uint8ClampedArray(FIXTURE_WIDTH * FIXTURE_HEIGHT * 4);
    for (let index = 0; index < groundTruth.length; index += 1) {
      const value = Math.round(26 + (groundTruth[index] ?? 0) * 204);
      const offset = index * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = Math.round((blurred[index] ?? 0) * 255);
    }
    return data;
  };

  return { groundTruth, makeData };
}

function boundaryMetrics(
  data: Uint8ClampedArray,
  groundTruth: Float32Array,
): { readonly mae: number; readonly f1: number } {
  let absoluteError = 0;
  let count = 0;
  let truePositive = 0;
  let falsePositive = 0;
  let falseNegative = 0;
  for (let y = 0; y < FIXTURE_HEIGHT; y += 1) {
    for (let x = 40; x < 58; x += 1) {
      const index = y * FIXTURE_WIDTH + x;
      const alpha = (data[index * 4 + 3] ?? 0) / 255;
      const expected = groundTruth[index] ?? 0;
      absoluteError += Math.abs(alpha - expected);
      count += 1;
      const predictedPositive = alpha >= 0.5;
      const expectedPositive = expected >= 0.5;
      if (predictedPositive && expectedPositive) {
        truePositive += 1;
      } else if (predictedPositive) {
        falsePositive += 1;
      } else if (expectedPositive) {
        falseNegative += 1;
      }
    }
  }
  return {
    mae: absoluteError / Math.max(1, count),
    f1: (2 * truePositive) / Math.max(1, 2 * truePositive + falsePositive + falseNegative),
  };
}

describe("refineRgbaGuided", () => {
  it("mejora el borde y recupera detalle de hebras frente al alpha desenfocado", () => {
    const { groundTruth, makeData } = strandFixture();
    const before = boundaryMetrics(makeData(), groundTruth);
    const data = makeData();
    const result = refineRgbaGuided(
      { data, width: FIXTURE_WIDTH, height: FIXTURE_HEIGHT },
      { despillStrength: 0 },
    );

    expect(result).toBe(data);
    const after = boundaryMetrics(result, groundTruth);
    expect(after.f1).toBeGreaterThan(before.f1);
    expect(after.mae).toBeLessThan(before.mae);
    for (const value of result) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(255);
    }
  });

  it("es determinista y no depende del tamaño de banda", () => {
    const { makeData } = strandFixture();
    const whole = refineRgbaGuided(
      { data: makeData(), width: FIXTURE_WIDTH, height: FIXTURE_HEIGHT },
      { bandHeight: 64, despillStrength: 0 },
    );
    const banded = refineRgbaGuided(
      { data: makeData(), width: FIXTURE_WIDTH, height: FIXTURE_HEIGHT },
      { bandHeight: 16, despillStrength: 0 },
    );
    const repeated = refineRgbaGuided(
      { data: makeData(), width: FIXTURE_WIDTH, height: FIXTURE_HEIGHT },
      { bandHeight: 16, despillStrength: 0 },
    );

    expect(Array.from(banded)).toEqual(Array.from(whole));
    expect(Array.from(repeated)).toEqual(Array.from(banded));
  });

  it("aplica despill en píxeles semitransparentes hacia el vecino opaco", () => {
    const data = new Uint8ClampedArray(3 * 3 * 4);
    for (let index = 0; index < 9; index += 1) {
      const offset = index * 4;
      data[offset] = 100;
      data[offset + 1] = 50;
      data[offset + 2] = 50;
      data[offset + 3] = 255;
    }
    const center = 4 * 4;
    data[center] = 0;
    data[center + 1] = 255;
    data[center + 2] = 0;
    data[center + 3] = 128;

    const withoutDespill = new Uint8ClampedArray(data);
    refineRgbaGuided(
      { data: withoutDespill, width: 3, height: 3 },
      { strength: 0, despillStrength: 0 },
    );
    expect(Array.from(withoutDespill)).toEqual(Array.from(data));

    const withDespill = new Uint8ClampedArray(data);
    refineRgbaGuided(
      { data: withDespill, width: 3, height: 3 },
      { strength: 0, despillStrength: 1 },
    );
    expect(withDespill[center + 3]).toBe(128);
    expect(withDespill[center + 1] ?? 255).toBeLessThan(255);
    expect(withDespill[center] ?? 0).toBeGreaterThan(0);
    expect(withDespill[center + 2] ?? 0).toBeGreaterThan(0);
    // Los píxeles totalmente opacos no se tocan.
    expect(Array.from(withDespill.subarray(0, 4))).toEqual([100, 50, 50, 255]);
  });

  it("mantiene alpha plano estable y acota opciones inválidas", () => {
    const width = 8;
    const height = 5;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let index = 0; index < width * height; index += 1) {
      const offset = index * 4;
      data[offset] = 120;
      data[offset + 1] = 120;
      data[offset + 2] = 120;
      data[offset + 3] = 200;
    }
    const result = refineRgbaGuided(
      { data, width, height },
      {
        radius: Number.NaN,
        eps: -1,
        strength: 4,
        despillStrength: -2,
        bandHeight: 1,
      },
    );
    expect(result).toBe(data);
    expect(Array.from(result.subarray(3, 4))).toEqual([200]);
    expect(Array.from(result.subarray(result.length - 4))).toEqual([120, 120, 120, 200]);
  });

  it("devuelve la entrada sin tocar en imágenes vacías o incompletas", () => {
    const tiny = new Uint8ClampedArray(4);
    expect(refineRgbaGuided({ data: tiny, width: 0, height: 8 })).toBe(tiny);
    expect(refineRgbaGuided({ data: tiny, width: 8, height: 0 })).toBe(tiny);
    expect(refineRgbaGuided({ data: tiny, width: 8, height: 8 })).toBe(tiny);
    expect(Array.from(tiny)).toEqual([0, 0, 0, 0]);
  });
});
