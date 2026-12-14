import type { ReadOptions } from "@/lib/image/types";

function abortError(): DOMException {
  return new DOMException("Lectura cancelada.", "AbortError");
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Lee el archivo completo con FileReader para poder mostrar progreso real y
 * abortar a mitad. El tamaño máximo (15 MB) hace que mantenerlo en memoria sea
 * seguro; el original nunca sale del navegador.
 */
export function readFileBytes(file: Blob, options: ReadOptions = {}): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(abortError());
      return;
    }

    const reader = new FileReader();
    let settled = false;

    function cleanup(): void {
      reader.onload = null;
      reader.onerror = null;
      reader.onabort = null;
      reader.onprogress = null;
      options.signal?.removeEventListener("abort", handleAbort);
    }

    function finish(callback: () => void): void {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      callback();
    }

    function handleAbort(): void {
      reader.abort();
      finish(() => reject(abortError()));
    }

    reader.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress?.(Math.min(1, event.loaded / event.total));
      }
    };
    reader.onerror = () => {
      finish(() => reject(new Error("No pudimos leer el archivo.")));
    };
    reader.onabort = () => {
      finish(() => reject(abortError()));
    };
    reader.onload = () => {
      const result = reader.result;
      if (!(result instanceof ArrayBuffer)) {
        finish(() => reject(new Error("El archivo no se pudo leer como binario.")));
        return;
      }
      finish(() => resolve(new Uint8Array(result)));
    };

    options.signal?.addEventListener("abort", handleAbort, { once: true });
    reader.readAsArrayBuffer(file);
  });
}
