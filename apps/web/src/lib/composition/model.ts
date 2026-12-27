/**
 * Modelo puro de composición (F10): fondo + transformación del sujeto.
 *
 * No conoce React, DOM ni Canvas. La máquina de estados y el editor comparten
 * estas estructuras para que undo/redo y los tests trabajen sobre los mismos
 * datos.
 */

export const COMPOSITION_WIDTH = 800;
export const COMPOSITION_HEIGHT = 1000;

export type BackgroundFit = "cover" | "contain";

export interface GradientStop {
  /** Hex normalizado (#rrggbb). */
  readonly color: string;
  /** Posición 0–100. */
  readonly position: number;
}

export type Background =
  | { readonly kind: "transparent" }
  | { readonly kind: "color"; readonly value: string }
  | {
      readonly kind: "gradient";
      readonly stops: readonly GradientStop[];
      readonly angle: number;
    }
  | { readonly kind: "library"; readonly id: string; readonly fit: BackgroundFit }
  | {
      readonly kind: "upload";
      readonly id: string;
      readonly name: string;
      readonly fit: BackgroundFit;
    }
  | {
      readonly kind: "ai";
      readonly prompt: string;
      /** Id del asset generado en memoria; ausente en fondos IA de ejemplo. */
      readonly id?: string;
      readonly fit?: BackgroundFit;
      readonly style?: string;
      readonly aspectRatio?: string;
      readonly origin?: "generated";
      readonly provider?: string;
      readonly model?: string;
      readonly modelVersion?: string;
      readonly costUsd?: number;
      readonly width?: number;
      readonly height?: number;
      readonly disclosure?: "generated-by-ai";
    };

export interface Transform {
  /** Multiplicador del encuadre base (fit) del sujeto. */
  readonly scale: number;
  /** Desplazamiento horizontal como fracción del lienzo (-1…1). */
  readonly x: number;
  /** Desplazamiento vertical como fracción del lienzo (-1…1). */
  readonly y: number;
  /** Rotación en grados (-180…180). */
  readonly rotation: number;
  /** Volteo horizontal. */
  readonly flipX: boolean;
}

export interface CompositionDoc {
  readonly background: Background;
  readonly transform: Transform;
}

export interface HistoryState<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
}

export const transparentBackground: Background = { kind: "transparent" };

export function defaultTransform(): Transform {
  return { scale: 1, x: 0, y: 0, rotation: 0, flipX: false };
}

export function initialComposition(): CompositionDoc {
  return { background: transparentBackground, transform: defaultTransform() };
}

/** Igualdad estructural suficiente para fondos (sin ciclos ni funciones). */
export function sameBackground(a: Background, b: Background): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  switch (a.kind) {
    case "transparent":
      return true;
    case "color":
      return a.value === (b as typeof a).value;
    case "gradient": {
      const other = b as typeof a;
      return (
        a.angle === other.angle &&
        a.stops.length === other.stops.length &&
        a.stops.every(
          (stop, index) =>
            stop.color === other.stops[index]?.color &&
            stop.position === other.stops[index]?.position,
        )
      );
    }
    case "library":
      return a.id === (b as typeof a).id && a.fit === (b as typeof a).fit;
    case "upload":
      return (
        a.id === (b as typeof a).id &&
        a.name === (b as typeof a).name &&
        a.fit === (b as typeof a).fit
      );
    case "ai": {
      const other = b as typeof a;
      return (
        a.prompt === other.prompt &&
        a.id === other.id &&
        (a.fit ?? "cover") === (other.fit ?? "cover")
      );
    }
  }
}

export function sameTransform(a: Transform, b: Transform): boolean {
  return (
    a.scale === b.scale &&
    a.x === b.x &&
    a.y === b.y &&
    a.rotation === b.rotation &&
    a.flipX === b.flipX
  );
}

export function sameComposition(a: CompositionDoc, b: CompositionDoc): boolean {
  return sameBackground(a.background, b.background) && sameTransform(a.transform, b.transform);
}

export function isInitialComposition(doc: CompositionDoc): boolean {
  return sameComposition(doc, initialComposition());
}

export function formatPercent(value: number, fractionDigits = 0): string {
  const rounded = Number(value.toFixed(fractionDigits));
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

export function backgroundKindLabel(background: Background): string {
  switch (background.kind) {
    case "transparent":
      return "Sin fondo (transparencia)";
    case "color":
      return `Color ${background.value.toUpperCase()}`;
    case "gradient":
      return "Degradado";
    case "library":
      return `Biblioteca: ${background.id}`;
    case "upload":
      return `Imagen propia: ${background.name}`;
    case "ai":
      return "Fondo generado por IA";
  }
}
