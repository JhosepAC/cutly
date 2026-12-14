import { z } from "zod";

const booleanFromString = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  AI_SERVICE_URL: z.url().optional(),
  AI_SERVICE_TOKEN: z.string().min(16).optional(),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default("Cutly"),
  SESSION_SECRET: z.string().min(32).optional(),
  CSRF_SECRET: z.string().min(32).optional(),
  IP_HASH_SALT: z.string().min(16).optional(),
  APP_ORIGIN: z.url().optional(),
  FEATURE_AI_BACKGROUNDS: booleanFromString,
  FEATURE_MANAGED_FALLBACK: booleanFromString,
  FEATURE_IDEMPOTENCY: booleanFromString,
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return parsed.data;
}

export const env = parseEnv();

/**
 * Secreto de desarrollo para que `pnpm dev` y los tests funcionen sin un `.env`
 * completo. En producción el arranque de las rutas BFF falla si no se define
 * `SESSION_SECRET`; nunca se usa este valor en un despliegue real.
 */
const developmentSecret = "cutly-development-session-secret-0001";

export function getSessionSecret(source: Record<string, string | undefined> = process.env): string {
  const parsed = parseEnv(source);

  if (parsed.SESSION_SECRET) {
    return parsed.SESSION_SECRET;
  }
  if (parsed.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET es obligatorio en producción (mínimo 32 caracteres).");
  }

  return developmentSecret;
}

export function getCsrfSecret(source: Record<string, string | undefined> = process.env): string {
  const parsed = parseEnv(source);

  if (parsed.CSRF_SECRET) {
    return parsed.CSRF_SECRET;
  }

  return getSessionSecret(source);
}

export function getAppOrigin(
  source: Record<string, string | undefined> = process.env,
): string | undefined {
  return parseEnv(source).APP_ORIGIN;
}

export function getIpHashSalt(source: Record<string, string | undefined> = process.env): string {
  return parseEnv(source).IP_HASH_SALT ?? getSessionSecret(source);
}
