/**
 * Cabeceras de seguridad comunes a todas las respuestas del BFF (F07/F15).
 *
 * Las páginas reciben su CSP con nonce desde `src/proxy.ts`; las respuestas de
 * API y los errores construidos a mano usan `securityHeaders()` con una CSP de
 * denegación por defecto para que ninguna ruta pueda olvidar las cabeceras.
 * `next.config.ts` aplica las cabeceras estáticas sin CSP para no duplicar una
 * política más restrictiva que rompa las páginas.
 */

export const API_CONTENT_SECURITY_POLICY =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export const SITE_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), browsing-topics=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
} as const;

export const SECURITY_HEADERS = {
  ...SITE_SECURITY_HEADERS,
  "Content-Security-Policy": API_CONTENT_SECURITY_POLICY,
} as const;

export function securityHeaders(): Record<string, string> {
  return { ...SECURITY_HEADERS };
}

export interface PageCspOptions {
  readonly nonce: string;
  readonly https?: boolean;
  readonly dev?: boolean;
}

/**
 * CSP de páginas con nonce por petición. `upgrade-insecure-requests` solo se
 * añade en HTTPS para no romper el flujo local/E2E sobre HTTP.
 */
export function pageContentSecurityPolicy({
  nonce,
  https = false,
  dev = false,
}: PageCspOptions): string {
  const scriptSources = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...(dev ? ["'unsafe-eval'"] : []),
  ];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
