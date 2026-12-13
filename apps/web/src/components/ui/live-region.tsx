export interface LiveRegionProps {
  /** Mensaje corto que se anuncia cuando cambia. */
  readonly message: string;
  readonly politeness?: "polite" | "assertive";
}

/**
 * Región viva silenciosa. El padre la remonta con `key` cuando cambia el estado,
 * de modo que el anuncio se produce sin estado interno ni efectos en cascada.
 */
export function LiveRegion({ message, politeness = "polite" }: LiveRegionProps) {
  return (
    <p role="status" aria-live={politeness} aria-atomic="true" className="sr-only">
      {message}
    </p>
  );
}
