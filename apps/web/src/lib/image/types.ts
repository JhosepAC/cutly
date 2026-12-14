/** Tipos compartidos por la capa de imagen (F06). */

export type InputFormat = "image/jpeg" | "image/png" | "image/webp";

/**
 * Motivos de rechazo de un archivo. Son estables: la UI traduce cada uno a un
 * mensaje accionable y los tests los usan como contrato.
 */
export type InvalidReason =
  "format" | "svg" | "heic" | "animated" | "size" | "pixels" | "dimensions" | "damaged";

export interface ImageLimits {
  readonly maxSourceBytes: number;
  readonly maxUploadBytes: number;
  readonly maxInputPixels: number;
  readonly minWidth: number;
  readonly minHeight: number;
  readonly inferenceMaxEdge: number;
}

export interface FileFacts {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly bytes: Uint8Array;
}

/** Opciones de lectura de bytes con progreso y cancelación. */
export interface ReadOptions {
  readonly onProgress?: ((progress: number) => void) | undefined;
  readonly signal?: AbortSignal | undefined;
}

/** Formatos que puede producir la normalización en el navegador. */
export type EncodedType = "image/webp" | "image/jpeg" | "image/png";

/**
 * Imagen de origen ya validada y normalizada. `previewUrl` es una object URL
 * que debe liberarse con el registro de assets; `inferenceBytes` es la copia
 * reducida que se enviará al BFF en F07.
 */
export interface SourceImage {
  readonly id: string;
  readonly name: string;
  /** Dimensiones ya corregidas por orientación EXIF. */
  readonly width: number;
  readonly height: number;
  /** Tamaño del archivo original en bytes. */
  readonly bytes: number;
  readonly type: InputFormat;
  readonly previewUrl: string;
  readonly inferenceBytes: Uint8Array;
  readonly inferenceType: EncodedType;
  readonly inferenceWidth: number;
  readonly inferenceHeight: number;
}

export const inputFormats: readonly InputFormat[] = ["image/jpeg", "image/png", "image/webp"];

export function isInputFormat(value: string): value is InputFormat {
  return (inputFormats as readonly string[]).includes(value);
}
