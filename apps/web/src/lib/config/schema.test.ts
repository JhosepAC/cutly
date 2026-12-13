import { describe, expect, it } from "vitest";
import {
  appConfigSchema,
  defaultAppConfig,
  isFeatureEnabled,
  type AppConfig,
} from "@/lib/config/schema";

describe("appConfigSchema", () => {
  it("accepts the default configuration", () => {
    expect(appConfigSchema.parse(defaultAppConfig)).toEqual(defaultAppConfig);
  });

  it("rejects unknown properties to stay aligned with the OpenAPI contract", () => {
    expect(() => appConfigSchema.parse({ ...defaultAppConfig, extra: true })).toThrow();
    expect(() =>
      appConfigSchema.parse({
        ...defaultAppConfig,
        limits: { ...defaultAppConfig.limits, extra: 1 },
      }),
    ).toThrow();
  });

  it("rejects out-of-contract values", () => {
    expect(() => appConfigSchema.parse({ ...defaultAppConfig, version: "" })).toThrow();
    expect(() =>
      appConfigSchema.parse({
        ...defaultAppConfig,
        formats: { input: ["image/gif"], output: ["image/png"] },
      }),
    ).toThrow();
    expect(() =>
      appConfigSchema.parse({
        ...defaultAppConfig,
        limits: { ...defaultAppConfig.limits, maxUploadBytes: 1 },
      }),
    ).toThrow();
  });

  it("reads feature flags", () => {
    const config: AppConfig = {
      ...defaultAppConfig,
      features: { aiBackgrounds: true, managedFallback: false, idempotency: true },
    };

    expect(isFeatureEnabled(config, "aiBackgrounds")).toBe(true);
    expect(isFeatureEnabled(config, "managedFallback")).toBe(false);
    expect(isFeatureEnabled(config, "idempotency")).toBe(true);
  });
});
