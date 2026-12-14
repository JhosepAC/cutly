import { formatMegabytes, formatMegapixels } from "@/lib/image/format";
import type { ImageLimits, InvalidReason } from "@/lib/image/types";

export interface InvalidMessage {
  readonly title: string;
  readonly body: string;
}

/**
 * Traduce un motivo de rechazo a copy accionable. El mensaje dice qué pasó y
 * qué hacer, sin culpar al usuario ni mostrar detalles técnicos.
 */
export function invalidMessage(reason: InvalidReason, limits: ImageLimits): InvalidMessage {
  switch (reason) {
    case "size":
      return {
        title: `La imagen supera los ${formatMegabytes(limits.maxSourceBytes)}.`,
        body: "Exporta una copia más ligera o redúcela antes de subirla. El límite se aplica al archivo original.",
      };
    case "pixels":
      return {
        title: `La imagen supera los ${formatMegapixels(limits.maxInputPixels)}.`,
        body: "Reduce el tamaño en píxeles y vuelve a intentarlo. El límite protege la memoria del navegador.",
      };
    case "dimensions":
      return {
        title: "La imagen es demasiado pequeña.",
        body: `El mínimo es de ${limits.minWidth} × ${limits.minHeight} px. Elige una imagen con más resolución.`,
      };
    case "svg":
      return {
        title: "Los SVG no se aceptan.",
        body: "Un SVG puede incluir código. Exporta el diseño a PNG o JPG antes de subirlo.",
      };
    case "heic":
      return {
        title: "HEIC/HEIF todavía no está soportado.",
        body: "En iPhone: Ajustes › Cámara › Formatos › Más compatible, o comparte la foto como JPG.",
      };
    case "animated":
      return {
        title: "Las imágenes animadas no están soportadas.",
        body: "Aceptamos JPG, PNG y WebP estáticos. Un GIF o un WebP animado puedes convertirlo a PNG con un solo fotograma.",
      };
    case "damaged":
      return {
        title: "No pudimos abrir la imagen.",
        body: "Puede estar dañada o incompleta. Comprueba que se abre en tu equipo y prueba con otra copia.",
      };
    case "format":
      return {
        title: "Este archivo no es una imagen compatible.",
        body: "Solo aceptamos JPG, PNG o WebP. Si el archivo es un PDF, HTML u otro documento, expórtalo como imagen.",
      };
  }
}
