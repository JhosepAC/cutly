/**
 * Cabeceras de seguridad comunes a todas las respuestas del BFF (F07).
 *
 * La política global vive en `next.config.ts`; esta función se aplica también a
 * las respuestas construidas a mano (Route Handlers y tests) para que ninguna
 * ruta pueda olvidarla.
 */

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
} as const;

export function securityHeaders(): Record<string, string> {
  return { ...SECURITY_HEADERS };
}
