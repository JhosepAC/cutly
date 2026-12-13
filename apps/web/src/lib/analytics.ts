/**
 * Analítica mínima y privacy-friendly (F05).
 *
 * Reglas:
 * - Solo eventos de una lista cerrada.
 * - Solo propiedades de una lista cerrada; nunca nombres de archivo, imágenes,
 *   prompts, correos ni identificadores de sesión.
 * - No se envía nada a terceros ni se cargan scripts remotos.
 * - En desarrollo se registra en consola; en producción queda en cola hasta que
 *   F15 defina el destino (o no se envía, que es el estado actual).
 */

export type AnalyticsEventName =
  | "page_view"
  | "state_change"
  | "cta_click"
  | "config_loaded"
  | "error_shown"
  | "theme_change"
  | "demo_reset";

export interface AnalyticsEvent {
  readonly name: AnalyticsEventName;
  readonly props?: Readonly<Record<string, string | number | boolean>>;
}

export interface AnalyticsSink {
  send(event: AnalyticsEvent): void;
}

const allowedNames: ReadonlySet<string> = new Set<AnalyticsEventName>([
  "page_view",
  "state_change",
  "cta_click",
  "config_loaded",
  "error_shown",
  "theme_change",
  "demo_reset",
]);

const allowedProps: ReadonlySet<string> = new Set([
  "path",
  "from",
  "to",
  "id",
  "code",
  "version",
  "theme",
  "surface",
]);

const MAX_QUEUE = 50;

export interface Analytics {
  track(event: AnalyticsEvent): void;
  drain(): readonly AnalyticsEvent[];
  clear(): void;
}

export function createAnalytics(sink?: AnalyticsSink): Analytics {
  let queue: AnalyticsEvent[] = [];

  return {
    track(event) {
      if (!allowedNames.has(event.name)) {
        return;
      }

      const entries = event.props
        ? Object.entries(event.props).filter(([key]) => allowedProps.has(key))
        : [];
      const props = entries.length > 0 ? Object.fromEntries(entries) : undefined;

      const safeEvent: AnalyticsEvent = props ? { name: event.name, props } : { name: event.name };
      queue = [...queue, safeEvent].slice(-MAX_QUEUE);
      sink?.send(safeEvent);
    },
    drain() {
      const drained = queue;
      queue = [];
      return drained;
    },
    clear() {
      queue = [];
    },
  };
}

export const analytics = createAnalytics(
  process.env.NODE_ENV === "development"
    ? { send: (event) => console.debug("[analytics]", event.name, event.props ?? {}) }
    : undefined,
);
