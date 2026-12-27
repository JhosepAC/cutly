import { ExportError } from "@/lib/export/errors";

export const DOWNLOAD_REVOKE_DELAY_MS = 1000;

function revokeLater(url: string): void {
  const revoke = () => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // La URL ya no existe o el entorno no permite revocarla.
    }
  };
  if (typeof setTimeout === "function") {
    setTimeout(revoke, DOWNLOAD_REVOKE_DELAY_MS);
  } else {
    revoke();
  }
}

/**
 * Inicia la descarga local con un ancla temporal. La object URL se revoca de
 * forma diferida para que el navegador pueda consumirla al iniciar la descarga.
 */
export function triggerDownload(blob: Blob, filename: string): void {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    throw new ExportError("download_failed", "El navegador no permite iniciar descargas locales.");
  }

  let url: string;
  try {
    url = URL.createObjectURL(blob);
  } catch (cause) {
    throw new ExportError("download_failed", "No se pudo crear el enlace de descarga.", cause);
  }

  let anchor: HTMLAnchorElement | null = null;
  try {
    anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    const parent = document.body ?? document.documentElement;
    parent.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } catch (cause) {
    try {
      anchor?.remove();
    } catch {
      // Limpieza best-effort.
    }
    revokeLater(url);
    throw new ExportError("download_failed", "No se pudo iniciar la descarga.", cause);
  }

  revokeLater(url);
}
