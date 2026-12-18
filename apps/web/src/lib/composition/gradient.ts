import { mixHex } from "@/lib/composition/color";
import type { GradientStop } from "@/lib/composition/model";

export interface GradientPreset {
  readonly id: string;
  readonly label: string;
  readonly stops: readonly GradientStop[];
  readonly angle: number;
}

export const MIN_GRADIENT_STOPS = 2;
export const MAX_GRADIENT_STOPS = 3;

export const gradientPresets: readonly GradientPreset[] = [
  {
    id: "sunset",
    label: "Atardecer",
    stops: [
      { color: "#f5b7a1", position: 0 },
      { color: "#c6f24e", position: 100 },
    ],
    angle: 135,
  },
  {
    id: "sage",
    label: "Salvia suave",
    stops: [
      { color: "#dbe5d0", position: 0 },
      { color: "#a3b18a", position: 100 },
    ],
    angle: 135,
  },
  {
    id: "dusk",
    label: "Dusk",
    stops: [
      { color: "#2a3442", position: 0 },
      { color: "#61748a", position: 100 },
    ],
    angle: 135,
  },
  {
    id: "paper",
    label: "Papel",
    stops: [
      { color: "#f7f8f6", position: 0 },
      { color: "#e8e4d8", position: 100 },
    ],
    angle: 135,
  },
];

export function clampAngle(angle: number): number {
  if (!Number.isFinite(angle)) {
    return 0;
  }
  const normalized = angle % 360;
  return Math.round(((normalized + 360) % 360) * 100) / 100;
}

export function clampPosition(position: number): number {
  if (!Number.isFinite(position)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(position * 100) / 100));
}

export function sortGradientStops(stops: readonly GradientStop[]): readonly GradientStop[] {
  return [...stops].sort((a, b) => a.position - b.position);
}

export function gradientToCss(stops: readonly GradientStop[], angle: number): string {
  const sorted = sortGradientStops(stops);
  const parts = sorted.map((stop) => `${stop.color} ${clampPosition(stop.position)}%`);
  return `linear-gradient(${clampAngle(angle)}deg, ${parts.join(", ")})`;
}

export function sameGradient(
  a: { readonly stops: readonly GradientStop[]; readonly angle: number },
  b: { readonly stops: readonly GradientStop[]; readonly angle: number },
): boolean {
  return (
    a.angle === b.angle &&
    a.stops.length === b.stops.length &&
    a.stops.every(
      (stop, index) =>
        stop.color === b.stops[index]?.color && stop.position === b.stops[index]?.position,
    )
  );
}

export function updateGradientStop(
  stops: readonly GradientStop[],
  index: number,
  patch: Partial<GradientStop>,
): readonly GradientStop[] {
  return stops.map((stop, current) => {
    if (current !== index) {
      return stop;
    }
    return {
      color: patch.color ?? stop.color,
      position: patch.position === undefined ? stop.position : clampPosition(patch.position),
    };
  });
}

export function addGradientStop(stops: readonly GradientStop[]): readonly GradientStop[] {
  if (stops.length >= MAX_GRADIENT_STOPS) {
    return stops;
  }
  const sorted = sortGradientStops(stops);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) {
    return stops;
  }
  const position = clampPosition((first.position + last.position) / 2);
  const color = mixHex(first.color, last.color, 0.5);
  return sortGradientStops([...sorted, { color, position }]);
}

export function removeGradientStop(
  stops: readonly GradientStop[],
  index: number,
): readonly GradientStop[] {
  if (stops.length <= MIN_GRADIENT_STOPS || index < 0 || index >= stops.length) {
    return stops;
  }
  return stops.filter((_, current) => current !== index);
}

export function presetGradient(preset: GradientPreset): {
  readonly kind: "gradient";
  readonly stops: readonly GradientStop[];
  readonly angle: number;
} {
  return {
    kind: "gradient",
    stops: preset.stops.map((stop) => ({ ...stop })),
    angle: preset.angle,
  };
}
