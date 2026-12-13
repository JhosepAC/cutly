import { defaultAppConfig, type AppConfig } from "@/lib/config/schema";

type ConfigSource = Record<string, string | undefined>;

function readFlag(source: ConfigSource, key: string): boolean {
  return source[key] === "true";
}

/**
 * Construye la configuración pública. Los límites son constantes del contrato;
 * solo los feature flags pueden variar por entorno.
 */
export function buildAppConfig(source: ConfigSource = process.env): AppConfig {
  return {
    ...defaultAppConfig,
    features: {
      aiBackgrounds: readFlag(source, "FEATURE_AI_BACKGROUNDS"),
      managedFallback: readFlag(source, "FEATURE_MANAGED_FALLBACK"),
      idempotency: readFlag(source, "FEATURE_IDEMPOTENCY"),
    },
  };
}
