export type ExportErrorCode =
  | "canvas_unavailable"
  | "tainted_canvas"
  | "canvas_limit"
  | "encode_failed"
  | "unsupported_format"
  | "download_failed";

export class ExportError extends Error {
  readonly code: ExportErrorCode;

  constructor(code: ExportErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "ExportError";
    this.code = code;
    if (cause !== undefined) {
      Object.defineProperty(this, "cause", {
        value: cause,
        configurable: true,
        writable: true,
      });
    }
  }
}

export function isExportError(error: unknown): error is ExportError {
  return error instanceof ExportError;
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { readonly name?: unknown }).name === "AbortError"
  );
}

export function createAbortError(): Error {
  if (typeof DOMException !== "undefined") {
    try {
      return new DOMException("Exportación cancelada.", "AbortError");
    } catch {
      // Algunos entornos no permiten construir DOMException; seguimos con Error.
    }
  }
  const error = new Error("Exportación cancelada.");
  error.name = "AbortError";
  return error;
}

export interface ExportErrorCopy {
  readonly title: string;
  readonly body: string;
  readonly canRetry: boolean;
  readonly canReduce: boolean;
}

/** Traduce cualquier fallo de exportación a copy accionable en español. */
export function describeExportError(error: unknown): ExportErrorCopy {
  if (isAbortError(error)) {
    return {
      title: "Exportación cancelada",
      body: "No se generó ningún archivo. Puedes intentarlo de nuevo cuando quieras.",
      canRetry: true,
      canReduce: false,
    };
  }
  if (isExportError(error)) {
    switch (error.code) {
      case "canvas_unavailable":
        return {
          title: "No se pudo preparar el lienzo",
          body: "Tu navegador no permitió crear el lienzo de exportación. Prueba con otro navegador o vuelve a intentarlo.",
          canRetry: true,
          canReduce: false,
        };
      case "tainted_canvas":
        return {
          title: "El navegador bloqueó la composición",
          body: "Una de las imágenes de fondo no permite leer el lienzo por seguridad. Prueba con un fondo propio o de la biblioteca.",
          canRetry: false,
          canReduce: false,
        };
      case "canvas_limit":
        return {
          title: "La imagen supera el límite del navegador",
          body: "Este dispositivo no puede componer una imagen tan grande. Prueba con un tamaño menor, como 2048 px.",
          canRetry: true,
          canReduce: true,
        };
      case "encode_failed":
        return {
          title: "No se pudo generar el archivo",
          body: "El navegador no pudo codificar la imagen con este formato o tamaño. Reintenta o elige un tamaño menor.",
          canRetry: true,
          canReduce: true,
        };
      case "unsupported_format":
        return {
          title: "Formato no disponible",
          body: "Tu navegador no puede exportar en WebP. Elige PNG o JPG para descargar la imagen.",
          canRetry: false,
          canReduce: false,
        };
      case "download_failed":
        return {
          title: "No se pudo iniciar la descarga",
          body: "El archivo se generó, pero el navegador bloqueó la descarga. Reintenta o permite descargas para este sitio.",
          canRetry: true,
          canReduce: false,
        };
    }
  }
  return {
    title: "No se pudo exportar la imagen",
    body: "Ocurrió un problema al preparar la descarga. Reintenta; tu composición sigue intacta.",
    canRetry: true,
    canReduce: false,
  };
}
