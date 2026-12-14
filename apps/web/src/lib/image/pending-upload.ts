/**
 * Puente entre la landing y el workspace (F06).
 *
 * El archivo elegido en la portada no se procesa allí: se guarda en memoria y
 * `/app` lo consume una sola vez al montar. Así la navegación no depende de
 * estado global de React ni de query strings con datos del archivo.
 */

let pending: File | null = null;

export function stashPendingUpload(file: File): void {
  pending = file;
}

export function takePendingUpload(): File | null {
  const file = pending;
  pending = null;
  return file;
}

export function hasPendingUpload(): boolean {
  return pending !== null;
}

export function clearPendingUpload(): void {
  pending = null;
}
