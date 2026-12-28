export interface LiveRegionProps {
  /** Mensaje corto que se anuncia cuando cambia. */
  readonly message: string;
  readonly politeness?: "polite" | "assertive";
  /** Identificador estable para auditorías y pruebas de accesibilidad. */
  readonly id?: string;
}

/**
 * Región viva silenciosa. El mensaje debe cambiar solo cuando haya algo nuevo
 * que anunciar; el elemento no se remonta para no repetir anuncios.
 */
export function LiveRegion({ message, politeness = "polite", id }: LiveRegionProps) {
  return (
    <p id={id} role="status" aria-live={politeness} aria-atomic="true" className="sr-only">
      {message}
    </p>
  );
}
