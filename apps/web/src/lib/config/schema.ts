import { z } from "zod";

const inputFormatSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);

export const appConfigSchema = z
  .object({
    version: z.string().min(1),
    limits: z
      .object({
        maxSourceBytes: z.literal(15_728_640),
        maxUploadBytes: z.literal(4_194_304),
        maxInputPixels: z.literal(20_000_000),
        minWidth: z.literal(64),
        minHeight: z.literal(64),
        inferenceMaxEdge: z.literal(2048),
        exportMaxEdge: z.literal(4096),
      })
      .strict(),
    formats: z
      .object({
        input: z.array(inputFormatSchema),
        output: z.array(z.literal("image/png")),
      })
      .strict(),
    features: z
      .object({
        aiBackgrounds: z.boolean(),
        managedFallback: z.boolean(),
        idempotency: z.boolean(),
      })
      .strict(),
    session: z
      .object({
        cookieName: z.literal("cutly_sid"),
        maxAgeSeconds: z.literal(86_400),
      })
      .strict(),
    timeouts: z
      .object({
        clientMs: z.literal(75_000),
        bffMs: z.literal(70_000),
        aiMs: z.literal(60_000),
      })
      .strict(),
  })
  .strict();

export type AppConfig = z.infer<typeof appConfigSchema>;
export type FeatureFlags = AppConfig["features"];
export type FeatureFlag = keyof FeatureFlags;

export const defaultAppConfig: AppConfig = {
  version: "1.0.0",
  limits: {
    maxSourceBytes: 15_728_640,
    maxUploadBytes: 4_194_304,
    maxInputPixels: 20_000_000,
    minWidth: 64,
    minHeight: 64,
    inferenceMaxEdge: 2048,
    exportMaxEdge: 4096,
  },
  formats: {
    input: ["image/jpeg", "image/png", "image/webp"],
    output: ["image/png"],
  },
  features: {
    aiBackgrounds: false,
    managedFallback: false,
    idempotency: false,
  },
  session: {
    cookieName: "cutly_sid",
    maxAgeSeconds: 86_400,
  },
  timeouts: {
    clientMs: 75_000,
    bffMs: 70_000,
    aiMs: 60_000,
  },
};

export function isFeatureEnabled(config: AppConfig, flag: FeatureFlag): boolean {
  return config.features[flag];
}
