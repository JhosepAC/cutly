/**
 * Verificación de origen para mutaciones (F07).
 *
 * Se combina con el double-submit de CSRF: un formulario cross-site no puede
 * leer `cutly_csrf`, y aunque lo intentara, `Origin`/`Sec-Fetch-Site` lo delata.
 */

export type OriginRejection = "origin" | "cross-site";

export interface OriginCheckInput {
  readonly requestUrl: string;
  readonly origin: string | null;
  readonly secFetchSite: string | null;
  readonly allowedOrigins: readonly string[];
}

export type OriginCheckResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: OriginRejection };

function normalizeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function allowedOriginSet(requestUrl: string, configured: string | undefined): Set<string> {
  const origins = new Set<string>();
  const requestOrigin = normalizeOrigin(requestUrl);
  const configuredOrigin = configured ? normalizeOrigin(configured) : null;

  if (requestOrigin) {
    origins.add(requestOrigin);
  }
  if (configuredOrigin) {
    origins.add(configuredOrigin);
  }

  return origins;
}

export function checkOrigin({
  requestUrl,
  origin,
  secFetchSite,
  allowedOrigins,
}: OriginCheckInput): OriginCheckResult {
  if (secFetchSite?.toLowerCase() === "cross-site") {
    return { ok: false, reason: "cross-site" };
  }

  if (origin === null) {
    // Peticiones no navegador (curl, tests) no envían Origin. El CSRF sigue
    // siendo obligatorio, así que no se abre una vía de mutación.
    return { ok: true };
  }

  const normalized = normalizeOrigin(origin);
  if (!normalized) {
    return { ok: false, reason: "origin" };
  }

  const allowed = new Set<string>();
  const requestOrigin = normalizeOrigin(requestUrl);
  if (requestOrigin) {
    allowed.add(requestOrigin);
  }
  for (const candidate of allowedOrigins) {
    const normalizedCandidate = normalizeOrigin(candidate);
    if (normalizedCandidate) {
      allowed.add(normalizedCandidate);
    }
  }

  return allowed.has(normalized) ? { ok: true } : { ok: false, reason: "origin" };
}
