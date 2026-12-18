/** Utilidades de color para fondos sólidos y degradados (F10). */

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Acepta #rgb, #rrggbb o sin #. Devuelve #rrggbb en minúsculas o null. */
export function normalizeHex(value: string): string | null {
  const match = HEX_PATTERN.exec(value.trim());
  if (!match) {
    return null;
  }
  const digits = match[1]?.toLowerCase() ?? "";
  const expanded =
    digits.length === 3
      ? digits
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : digits;
  return `#${expanded}`;
}

export function formatHexLabel(value: string): string {
  const normalized = normalizeHex(value);
  return (normalized ?? value).toUpperCase();
}

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export function hexToRgb(value: string): Rgb | null {
  const normalized = normalizeHex(value);
  if (!normalized) {
    return null;
  }
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** Mezcla lineal entre dos colores hex (para añadir un tercer stop). */
export function mixHex(a: string, b: string, t = 0.5): string {
  const first = hexToRgb(a);
  const second = hexToRgb(b);
  if (!first || !second) {
    return normalizeHex(a) ?? "#ffffff";
  }
  return rgbToHex({
    r: first.r + (second.r - first.r) * t,
    g: first.g + (second.g - first.g) * t,
    b: first.b + (second.b - first.b) * t,
  });
}
