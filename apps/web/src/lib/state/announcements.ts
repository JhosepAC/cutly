import { processErrorCopy } from "@/lib/state/error-messages";
import {
  processingStages,
  stageIndex,
  stageLabels,
  type WorkspaceState,
} from "@/lib/state/machine";

/**
 * Frase corta para la región viva. Depende solo del estado visible: los
 * cambios de progreso de exportación no generan un anuncio nuevo.
 */
export function announcementFor(state: WorkspaceState): string {
  switch (state.status) {
    case "idle":
      return "Listo. Elige, arrastra o pega una imagen para empezar.";
    case "validating":
      return "Comprobando la imagen y corrigiendo la orientación.";
    case "invalid":
      return "El archivo no es válido. Puedes elegir otro.";
    case "ready":
      return "Imagen validada y lista. Preview disponible.";
    case "processing": {
      const step = `Etapa ${stageIndex(state.stage) + 1} de ${processingStages.length}: ${
        stageLabels[state.stage]
      }.`;
      return state.longRunning
        ? `${step} Está tardando un poco más de lo habitual; puedes esperar o cancelar.`
        : `${step} Puedes cancelar y conservar la imagen.`;
    }
    case "result":
      return "Resultado simulado. Puedes editar el fondo o descargar.";
    case "editing":
      return "Editando el fondo de la composición simulada.";
    case "comparing":
      return "Comparando antes y después (simulado).";
    case "exporting":
      return "Preparando la descarga. Componiendo la imagen en tu navegador.";
    case "exported":
      return "Descarga completada. El archivo está en tu dispositivo.";
    case "error": {
      const copy = processErrorCopy(state.error);
      return `El recorte no terminó. ${copy.title} ${copy.body}`;
    }
    case "rateLimited":
      return "Límite temporal activo. Espera antes de reintentar.";
    case "offline":
      return "Sin conexión. Puedes seguir con lo que ya tienes.";
    case "unsaved":
      return "Diálogo de cambios sin descargar.";
  }
}
