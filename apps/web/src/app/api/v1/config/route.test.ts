// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/config/route";
import { appConfigSchema } from "@/lib/config/schema";

describe("GET /api/v1/config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the public configuration matching the contract", async () => {
    const response = GET();
    const body = (await response.json()) as unknown;

    expect(response.status).toBe(200);
    expect(appConfigSchema.parse(body)).toBeTruthy();
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(response.headers.get("X-Request-Id")).toBeTruthy();
  });

  it("exposes feature flags from the environment", async () => {
    vi.stubEnv("FEATURE_AI_BACKGROUNDS", "true");
    vi.stubEnv("FEATURE_IDEMPOTENCY", "true");

    const body = (await GET().json()) as { features: Record<string, boolean> };

    expect(body.features.aiBackgrounds).toBe(true);
    expect(body.features.idempotency).toBe(true);
    expect(body.features.managedFallback).toBe(false);
  });
});
