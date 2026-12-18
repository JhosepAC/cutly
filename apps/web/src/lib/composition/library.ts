import manifestJson from "../../../public/backgrounds/manifest.json";
import type { Background, BackgroundFit } from "@/lib/composition/model";

export interface LibraryBackgroundItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly thumb: string;
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly license: string;
  readonly licenseUrl: string;
  readonly author: string;
  readonly attribution: string;
  readonly tags: readonly string[];
}

export interface BackgroundManifest {
  readonly version: number;
  readonly license: string;
  readonly items: readonly LibraryBackgroundItem[];
}

/**
 * Valida el manifest curado en runtime/tests. Un ítem sin licencia o sin
 * atribución se rechaza para que nunca llegue a la UI sin trazabilidad legal.
 */
export function parseBackgroundManifest(input: unknown): BackgroundManifest {
  if (typeof input !== "object" || input === null) {
    throw new Error("Manifest de fondos inválido.");
  }
  const raw = input as Record<string, unknown>;
  if (typeof raw.version !== "number" || !Array.isArray(raw.items)) {
    throw new Error("Manifest de fondos incompleto.");
  }
  const seen = new Set<string>();
  const items: LibraryBackgroundItem[] = raw.items.map((entry, index) => {
    if (typeof entry !== "object" || entry === null) {
      throw new Error(`Fondo inválido en posición ${index}.`);
    }
    const item = entry as Record<string, unknown>;
    const required = [
      "id",
      "name",
      "description",
      "thumb",
      "src",
      "license",
      "licenseUrl",
      "author",
      "attribution",
    ] as const;
    for (const field of required) {
      if (typeof item[field] !== "string" || (item[field] as string).trim() === "") {
        throw new Error(`Fondo sin "${field}" en posición ${index}.`);
      }
    }
    const id = item.id as string;
    if (seen.has(id)) {
      throw new Error(`Id de fondo duplicado: ${id}.`);
    }
    seen.add(id);
    if (
      typeof item.width !== "number" ||
      typeof item.height !== "number" ||
      item.width <= 0 ||
      item.height <= 0
    ) {
      throw new Error(`Dimensiones inválidas para el fondo ${id}.`);
    }
    if (!Array.isArray(item.tags) || !item.tags.every((tag) => typeof tag === "string")) {
      throw new Error(`Tags inválidos para el fondo ${id}.`);
    }
    return {
      id,
      name: item.name as string,
      description: item.description as string,
      thumb: item.thumb as string,
      src: item.src as string,
      width: item.width,
      height: item.height,
      license: item.license as string,
      licenseUrl: item.licenseUrl as string,
      author: item.author as string,
      attribution: item.attribution as string,
      tags: item.tags as readonly string[],
    };
  });
  return {
    version: raw.version,
    license: typeof raw.license === "string" ? raw.license : "CC0-1.0",
    items,
  };
}

export const backgroundManifest: BackgroundManifest = parseBackgroundManifest(manifestJson);
export const libraryBackgrounds: readonly LibraryBackgroundItem[] = backgroundManifest.items;

export function getLibraryItem(id: string): LibraryBackgroundItem | undefined {
  return libraryBackgrounds.find((item) => item.id === id);
}

export function libraryBackground(id: string, fit: BackgroundFit = "cover"): Background {
  return { kind: "library", id, fit };
}
