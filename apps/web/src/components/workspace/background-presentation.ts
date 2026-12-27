import type { CSSProperties } from "react";
import { gradientToCss } from "@/lib/composition/gradient";
import { getLibraryItem } from "@/lib/composition/library";
import type { Background, GradientStop } from "@/lib/composition/model";

export const colorBackgrounds = [
  { label: "Lima", value: "#c6f24e" },
  { label: "Arena", value: "#e8dfcf" },
  { label: "Salvia", value: "#b7c9bd" },
  { label: "Tinta", value: "#141b23" },
  { label: "Melocotón", value: "#f2b8a0" },
  { label: "Cielo", value: "#d7e4f2" },
] as const;

export const checkerboardStyle: CSSProperties = {
  backgroundColor: "var(--color-checker-b)",
  backgroundImage:
    "linear-gradient(45deg, var(--color-checker-a) 25%, transparent 25%, transparent 75%, var(--color-checker-a) 75%), linear-gradient(45deg, var(--color-checker-a) 25%, transparent 25%, transparent 75%, var(--color-checker-a) 75%)",
  backgroundPosition: "0 0, 8px 8px",
  backgroundSize: "16px 16px",
};

export interface BackgroundPresentation {
  readonly className?: string;
  readonly style: CSSProperties;
}

/** Representación CSS para swatches y miniaturas (el stage usa Canvas). */
export function backgroundCss(
  background: Background,
  uploadUrl?: string | null,
  aiUrl?: string | null,
): BackgroundPresentation {
  switch (background.kind) {
    case "transparent":
      return { className: "checkerboard", style: checkerboardStyle };
    case "color":
      return { style: { backgroundColor: background.value } };
    case "gradient":
      return { style: { backgroundImage: gradientToCss(background.stops, background.angle) } };
    case "library": {
      const item = getLibraryItem(background.id);
      return item
        ? { style: { backgroundImage: `url(${item.thumb})`, backgroundSize: "cover" } }
        : { style: { backgroundColor: "#cfd8d3" } };
    }
    case "upload":
      return uploadUrl
        ? { style: { backgroundImage: `url(${uploadUrl})`, backgroundSize: "cover" } }
        : { style: { backgroundColor: "#cfd8d3" } };
    case "ai":
      return aiUrl
        ? { style: { backgroundImage: `url(${aiUrl})`, backgroundSize: "cover" } }
        : {
            style: {
              backgroundImage: "linear-gradient(135deg, #dbe5d0, #a3b18a)",
            },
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
      return getLibraryItem(background.id)?.name ?? "Biblioteca";
    case "upload":
      return `Imagen propia: ${background.name}`;
    case "ai":
      return "Fondo generado por IA";
  }
}

export function gradientPreviewStyle(stops: readonly GradientStop[], angle: number): CSSProperties {
  return { backgroundImage: gradientToCss(stops, angle) };
}
