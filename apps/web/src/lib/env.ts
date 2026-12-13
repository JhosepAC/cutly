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
