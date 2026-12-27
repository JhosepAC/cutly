"use client";

import { useEffect, useState } from "react";
import { getLibraryItem } from "@/lib/composition/library";
import { transparentBackground, type Background } from "@/lib/composition/model";
import {
  loadLayerImage,
  buildSimulatedCutout,
  type SimulatedSubject,
} from "@/lib/composition/subject";
import type { LayerImage } from "@/lib/composition/renderer";

/** Carga una imagen (fondo de biblioteca/propio) con CORS seguro y la libera al cambiar. */
export function useLayerImage(
  url: string | undefined,
  options: { readonly crossOrigin?: boolean } = {},
): LayerImage | null {
  const [state, setState] = useState<{ readonly key: string; readonly image: LayerImage } | null>(
    null,
  );
  const crossOrigin = options.crossOrigin ?? false;

  useEffect(() => {
    if (!url) {
      return;
    }
    let cancelled = false;
    loadLayerImage(url, { crossOrigin }).then(
      (image) => {
        if (!cancelled) {
          setState({ key: url, image });
        }
      },
      () => {
        if (!cancelled) {
          setState(null);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url, crossOrigin]);

  return state && state.key === url ? state.image : null;
}

/** Genera el recorte simulado con alpha para previsualizar la composición. */
export function useSimulatedSubject(
  image: { readonly id: string; readonly previewUrl: string } | undefined,
): LayerImage | null {
  const [state, setState] = useState<{
    readonly key: string;
    readonly layer: SimulatedSubject;
  } | null>(null);
  const key = image ? `${image.id}:${image.previewUrl}` : undefined;

  useEffect(() => {
    if (!image || !key) {
      return;
    }
    let cancelled = false;
    loadLayerImage(image.previewUrl)
      .then((layer) => {
        if (cancelled) {
          return;
        }
        const source = layer.source;
        if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
          const cutout = buildSimulatedCutout(source, key);
          if (cutout) {
            setState({ key, layer: cutout });
            return;
          }
        }
        setState({ key, layer: { source, width: layer.width, height: layer.height, key } });
      })
      .catch(() => {
        if (!cancelled) {
          setState(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [image, key]);

  return state && state.key === key ? state.layer : null;
}

export interface CompositionLayerSource {
  readonly image?: { readonly id: string; readonly previewUrl: string } | undefined;
  readonly background?: Background | undefined;
  /** Object URL del fondo propio activo (nunca sale del navegador). */
  readonly uploadBackgroundUrl?: string | null | undefined;
  /** Object URL del PNG generado por IA activo (nunca sale del navegador). */
  readonly aiBackgroundUrl?: string | null | undefined;
}

export interface CompositionLayers {
  readonly backgroundImage: LayerImage | null;
  readonly subject: LayerImage | null;
}

/**
 * Resuelve las dos capas de la composición (fondo y sujeto) una sola vez para
 * la preview y la exportación. Los fondos de biblioteca se cargan con CORS para
 * que el canvas no quede contaminado.
 */
export function useCompositionLayers({
  image,
  background,
  uploadBackgroundUrl = null,
  aiBackgroundUrl = null,
}: CompositionLayerSource): CompositionLayers {
  const compositionBackground = background ?? transparentBackground;
  let backgroundUrl: string | undefined;
  let backgroundCrossOrigin = false;
  if (compositionBackground.kind === "library") {
    backgroundUrl = getLibraryItem(compositionBackground.id)?.src;
    backgroundCrossOrigin = true;
  } else if (compositionBackground.kind === "upload") {
    backgroundUrl = uploadBackgroundUrl ?? undefined;
  } else if (compositionBackground.kind === "ai") {
    backgroundUrl = aiBackgroundUrl ?? undefined;
  }
  const backgroundImage = useLayerImage(backgroundUrl, { crossOrigin: backgroundCrossOrigin });
  const subject = useSimulatedSubject(image);
  return { backgroundImage, subject };
}
