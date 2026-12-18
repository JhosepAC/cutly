"use client";

import { useEffect, useState } from "react";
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
