import type { Background } from "@/lib/state/machine";

/**
 * Fondos de demostración para la composición simulada (F05–F06). La imagen ya
 * es real y validada; el recorte y la composición llegarán en F08/F10.
 */

export const colorBackgrounds = [
  { label: "Lima", value: "#c6f24e" },
  { label: "Arena", value: "#e8b98a" },
  { label: "Salvia", value: "#a3b18a" },
  { label: "Tinta", value: "#0b0f14" },
  { label: "Melocotón", value: "#f5b7a1" },
  { label: "Cielo", value: "#a9cce3" },
] as const;

export const gradientBackgrounds = [
  { label: "Atardecer", value: "linear-gradient(135deg, #f5b7a1, #c6f24e)" },
  { label: "Salvia suave", value: "linear-gradient(135deg, #dbe5d0, #a3b18a)" },
  { label: "Dusk", value: "linear-gradient(135deg, #2a3442, #61748a)" },
  { label: "Papel", value: "linear-gradient(135deg, #f7f8f6, #e8e4d8)" },
] as const;

export const libraryBackgrounds = [
  { id: "paper", label: "Papel", value: "#e8e4d8" },
  { id: "canvas", label: "Lienzo", value: "#efe7d6" },
  { id: "grain", label: "Grano", value: "#d9d2c3" },
  { id: "grid", label: "Cuadrícula", value: "#cfd8d3" },
] as const;

export function backgroundCss(background: Background): {
  readonly className: string;
  readonly style: { backgroundColor?: string; backgroundImage?: string };
} {
  switch (background.kind) {
    case "transparent":
      return {
        className:
          "bg-[repeating-conic-gradient(var(--color-checker-a)_0_25%,var(--color-checker-b)_0_50%)] bg-[length:24px_24px]",
        style: {},
      };
    case "color":
      return { className: "", style: { backgroundColor: background.value } };
    case "gradient":
      return { className: "", style: { backgroundImage: background.value } };
    case "library": {
      const item = libraryBackgrounds.find((entry) => entry.id === background.id);
      return { className: "", style: { backgroundColor: item?.value ?? "#cfd8d3" } };
    }
    case "ai":
      return {
        className: "",
        style: { backgroundImage: "linear-gradient(135deg, #f5d0a9, #f7f8f6 55%, #c6f24e)" },
      };
  }
}

export function backgroundLabel(background: Background): string {
  switch (background.kind) {
    case "transparent":
      return "Sin fondo (transparencia)";
    case "color":
      return `Color ${background.value.toUpperCase()}`;
    case "gradient":
      return "Degradado";
    case "library":
      return libraryBackgrounds.find((item) => item.id === background.id)?.label ?? "Biblioteca";
    case "ai":
      return "Fondo generado por IA";
  }
}
