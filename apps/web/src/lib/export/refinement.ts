/**
 * Refinado guiado de alpha y despill de color para exportación >2048 px
 * (ADR-0009). Es código puro sobre `Uint8ClampedArray` para poder ejecutarse
 * en un Web Worker o en el hilo principal como fallback.
 *
 * El filtro guiado usa la luminancia del propio sujeto (el original ya
 * escalado) como guía y el canal alpha como máscara a refinar. Se procesa por
 * bandas con halo para acotar la memoria (O(ancho × banda), no O(píxeles)).
 */

export interface RgbaImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

export interface GuidedRefinementOptions {
  /** Radio de la ventana del filtro guiado (1–8 px). */
  readonly radius?: number | undefined;
  /** Regularización del filtro guiado (varianza mínima). */
  readonly eps?: number | undefined;
  /** Mezcla entre alpha original (0) y refinado (1). */
  readonly strength?: number | undefined;
  /** Intensidad del despill en píxeles semitransparentes (0 = sin despill). */
  readonly despillStrength?: number | undefined;
  /** Altura de banda para acotar memoria. */
  readonly bandHeight?: number | undefined;
}

export const DEFAULT_REFINEMENT_RADIUS = 4;
export const DEFAULT_REFINEMENT_EPS = 0.008;
export const DEFAULT_REFINEMENT_STRENGTH = 0.85;
export const DEFAULT_REFINEMENT_DESPILL = 0.5;
const DEFAULT_BAND_HEIGHT = 256;

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function clampIndex(value: number, max: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > max) {
    return max;
  }
  return value;
}

/**
 * Media de caja separable con bordes replicados. `out` puede ser el mismo array
 * que `src`: la pasada horizontal se escribe primero en `scratch`.
 */
function boxMean(
  src: Float32Array,
  width: number,
  height: number,
  radius: number,
  scratch: Float32Array,
  out: Float32Array,
): void {
  const windowSize = radius * 2 + 1;
  const inverse = 1 / windowSize;
  const maxX = width - 1;
  const maxY = height - 1;

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let sum = 0;
    for (let k = -radius; k <= radius; k += 1) {
      sum += src[row + clampIndex(k, maxX)] ?? 0;
    }
    scratch[row] = sum * inverse;
    for (let x = 1; x < width; x += 1) {
      const add = src[row + clampIndex(x + radius, maxX)] ?? 0;
      const remove = src[row + clampIndex(x - radius - 1, maxX)] ?? 0;
      sum += add - remove;
      scratch[row + x] = sum * inverse;
    }
  }

  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let k = -radius; k <= radius; k += 1) {
      sum += scratch[clampIndex(k, maxY) * width + x] ?? 0;
    }
    out[x] = sum * inverse;
    for (let y = 1; y < height; y += 1) {
      const add = scratch[clampIndex(y + radius, maxY) * width + x] ?? 0;
      const remove = scratch[clampIndex(y - radius - 1, maxY) * width + x] ?? 0;
      sum += add - remove;
      out[y * width + x] = sum * inverse;
    }
  }
}

/**
 * Refina el alpha con filtro guiado (self-guided por luminancia) y reduce el
 * halo de color en el borde con despill hacia el vecino opaco más cercano.
 * Modifica `image.data` in-place y lo devuelve.
 */
export function refineRgbaGuided(
  image: RgbaImageData,
  options: GuidedRefinementOptions = {},
): Uint8ClampedArray {
  const width = Math.max(0, Math.floor(image.width));
  const height = Math.max(0, Math.floor(image.height));
  const data = image.data;
  if (width === 0 || height === 0 || data.length < width * height * 4) {
    return data;
  }

  const radius = clampInt(options.radius ?? DEFAULT_REFINEMENT_RADIUS, 1, 8, 4);
  const eps = Math.max(1e-6, options.eps ?? DEFAULT_REFINEMENT_EPS);
  const strength = clamp01(options.strength ?? DEFAULT_REFINEMENT_STRENGTH);
  const despill = clamp01(options.despillStrength ?? DEFAULT_REFINEMENT_DESPILL);
  const bandHeight = clampInt(
    options.bandHeight ?? DEFAULT_BAND_HEIGHT,
    16,
    height,
    DEFAULT_BAND_HEIGHT,
  );
  const halo = radius * 2 + 2;

  const maxBandHeight = Math.min(height, bandHeight + halo * 2);
  const maxPixels = width * maxBandHeight;
  const guide = new Float32Array(maxPixels);
  const alpha = new Float32Array(maxPixels);
  const meanGuide = new Float32Array(maxPixels);
  const meanAlpha = new Float32Array(maxPixels);
  const workA = new Float32Array(maxPixels);
  const workB = new Float32Array(maxPixels);
  const scratch = new Float32Array(maxPixels);
  const bandOriginal = new Uint8ClampedArray(maxPixels * 4);

  // Se conservan solo las `halo` filas originales anteriores a la banda para
  // no duplicar la imagen completa (memoria O(ancho × banda)).
  let carry: Uint8ClampedArray | null = null;
  let carryStartRow = 0;

  for (let y0 = 0; y0 < height; y0 += bandHeight) {
    const y1 = Math.min(height, y0 + bandHeight);
    const sourceY0 = Math.max(0, y0 - halo);
    const sourceY1 = Math.min(height, y1 + halo);
    const bandRows = sourceY1 - sourceY0;
    const pixels = width * bandRows;

    const carryRows = Math.max(0, y0 - sourceY0);
    for (let row = 0; row < carryRows; row += 1) {
      const globalY = sourceY0 + row;
      const from = (globalY - carryStartRow) * width * 4;
      bandOriginal.set(carry!.subarray(from, from + width * 4), row * width * 4);
    }
    for (let row = carryRows; row < bandRows; row += 1) {
      const globalY = sourceY0 + row;
      const from = globalY * width * 4;
      bandOriginal.set(data.subarray(from, from + width * 4), row * width * 4);
    }

    for (let row = 0; row < bandRows; row += 1) {
      const rowBase = row * width * 4;
      for (let x = 0; x < width; x += 1) {
        const sourceIndex = rowBase + x * 4;
        const target = row * width + x;
        const r = bandOriginal[sourceIndex] ?? 0;
        const g = bandOriginal[sourceIndex + 1] ?? 0;
        const b = bandOriginal[sourceIndex + 2] ?? 0;
        guide[target] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        alpha[target] = (bandOriginal[sourceIndex + 3] ?? 0) / 255;
      }
    }

    boxMean(guide, width, bandRows, radius, scratch, meanGuide);
    boxMean(alpha, width, bandRows, radius, scratch, meanAlpha);

    // workA = varianza(I) + eps
    for (let index = 0; index < pixels; index += 1) {
      const value = guide[index] ?? 0;
      workA[index] = value * value;
    }
    boxMean(workA, width, bandRows, radius, scratch, workA);
    for (let index = 0; index < pixels; index += 1) {
      const meanI = meanGuide[index] ?? 0;
      workA[index] = (workA[index] ?? 0) - meanI * meanI + eps;
    }

    // workB = covarianza(I, alpha) y después coeficiente a
    for (let index = 0; index < pixels; index += 1) {
      workB[index] = (guide[index] ?? 0) * (alpha[index] ?? 0);
    }
    boxMean(workB, width, bandRows, radius, scratch, workB);
    for (let index = 0; index < pixels; index += 1) {
      const covariance = (workB[index] ?? 0) - (meanGuide[index] ?? 0) * (meanAlpha[index] ?? 0);
      workB[index] = covariance / (workA[index] ?? eps);
    }

    // workA = coeficiente b
    for (let index = 0; index < pixels; index += 1) {
      workA[index] = (meanAlpha[index] ?? 0) - (workB[index] ?? 0) * (meanGuide[index] ?? 0);
    }

    // Medias de a y b en la ventana -> alpha refinado.
    boxMean(workB, width, bandRows, radius, scratch, workB);
    boxMean(workA, width, bandRows, radius, scratch, workA);

    // Snapshot de las últimas filas originales de esta banda para la siguiente.
    let nextCarry: Uint8ClampedArray | null = null;
    let nextCarryStart = 0;
    if (y1 < height) {
      nextCarryStart = Math.max(0, y1 - halo);
      const nextCarryRows = y1 - nextCarryStart;
      nextCarry = new Uint8ClampedArray(nextCarryRows * width * 4);
      for (let row = 0; row < nextCarryRows; row += 1) {
        const globalY = nextCarryStart + row;
        const destination = row * width * 4;
        if (globalY < y0) {
          const from = (globalY - carryStartRow) * width * 4;
          nextCarry.set(carry!.subarray(from, from + width * 4), destination);
        } else {
          const from = (globalY - sourceY0) * width * 4;
          nextCarry.set(bandOriginal.subarray(from, from + width * 4), destination);
        }
      }
    }

    const innerStart = y0 - sourceY0;
    const innerEnd = y1 - sourceY0;
    for (let row = innerStart; row < innerEnd; row += 1) {
      const globalY = sourceY0 + row;
      const bandRowBase = row * width * 4;
      const outputRowBase = globalY * width * 4;
      for (let x = 0; x < width; x += 1) {
        const localIndex = row * width + x;
        const bandIndex = bandRowBase + x * 4;
        const meanA = workB[localIndex] ?? 0;
        const meanB = workA[localIndex] ?? 0;
        const refined = clamp01(meanA * (guide[localIndex] ?? 0) + meanB);
        const originalAlpha = alpha[localIndex] ?? 0;
        const outputAlpha = clamp01(originalAlpha + strength * (refined - originalAlpha));

        const outputIndex = outputRowBase + x * 4;
        data[outputIndex + 3] = Math.round(outputAlpha * 255);

        if (despill > 0 && originalAlpha > 0.02 && originalAlpha < 0.85) {
          let bestAlpha = originalAlpha;
          let bestIndex = -1;
          for (let dy = -1; dy <= 1; dy += 1) {
            const ny = clampIndex(globalY + dy, height - 1);
            const neighborRow = ny - sourceY0;
            for (let dx = -1; dx <= 1; dx += 1) {
              if (dx === 0 && dy === 0) {
                continue;
              }
              const nx = clampIndex(x + dx, width - 1);
              const neighborIndex = (neighborRow * width + nx) * 4;
              const neighborAlpha = (bandOriginal[neighborIndex + 3] ?? 0) / 255;
              if (neighborAlpha > bestAlpha) {
                bestAlpha = neighborAlpha;
                bestIndex = neighborIndex;
              }
            }
          }
          if (bestIndex >= 0) {
            const edgeFactor = clamp01((0.85 - originalAlpha) / 0.85);
            const mix = edgeFactor * despill;
            const r = bandOriginal[bandIndex] ?? 0;
            const g = bandOriginal[bandIndex + 1] ?? 0;
            const b = bandOriginal[bandIndex + 2] ?? 0;
            data[outputIndex] = Math.round(r + ((bandOriginal[bestIndex] ?? 0) - r) * mix);
            data[outputIndex + 1] = Math.round(g + ((bandOriginal[bestIndex + 1] ?? 0) - g) * mix);
            data[outputIndex + 2] = Math.round(b + ((bandOriginal[bestIndex + 2] ?? 0) - b) * mix);
          }
        }
      }
    }

    if (nextCarry) {
      carry = nextCarry;
      carryStartRow = nextCarryStart;
    }
  }

  return data;
}
