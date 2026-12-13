import { appConfigSchema, type AppConfig } from "@/lib/config/schema";

export const CONFIG_ENDPOINT = "/api/v1/config";

export class ConfigError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ConfigError";
    this.status = status;
  }
}

export interface FetchConfigOptions {
  readonly signal?: AbortSignal;
  readonly fetcher?: typeof fetch;
}

/** Cliente del contrato `/api/v1/config`. Valida la respuesta antes de usarla. */
export async function fetchAppConfig({
  signal,
  fetcher = fetch,
}: FetchConfigOptions = {}): Promise<AppConfig> {
  const response = await fetcher(CONFIG_ENDPOINT, {
    headers: { accept: "application/json" },
    cache: "no-store",
    ...(signal ? { signal } : {}),
  });

  if (!response.ok) {
    throw new ConfigError(`La configuración respondió ${response.status}.`, response.status);
  }

  const payload: unknown = await response.json();
  const parsed = appConfigSchema.safeParse(payload);

  if (!parsed.success) {
    throw new ConfigError("La configuración no cumple el contrato.");
  }

  return parsed.data;
}
