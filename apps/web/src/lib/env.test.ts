import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

describe("parseEnv", () => {
  it("applies safe defaults", () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: "development",
      NEXT_PUBLIC_APP_NAME: "Cutly",
      FEATURE_AI_BACKGROUNDS: false,
      FEATURE_MANAGED_FALLBACK: false,
      FEATURE_IDEMPOTENCY: false,
    });
  });

  it("accepts a valid AI service configuration", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      AI_SERVICE_URL: "http://ai:8000",
      AI_SERVICE_TOKEN: "0123456789abcdef",
    });

    expect(env.AI_SERVICE_URL).toBe("http://ai:8000");
    expect(env.AI_SERVICE_TOKEN).toBe("0123456789abcdef");
  });

  it("parses feature flags from strings", () => {
    const env = parseEnv({
      FEATURE_AI_BACKGROUNDS: "true",
      FEATURE_MANAGED_FALLBACK: "false",
      FEATURE_IDEMPOTENCY: "true",
    });

    expect(env.FEATURE_AI_BACKGROUNDS).toBe(true);
    expect(env.FEATURE_MANAGED_FALLBACK).toBe(false);
    expect(env.FEATURE_IDEMPOTENCY).toBe(true);
  });

  it("rejects an invalid AI service URL", () => {
    expect(() => parseEnv({ AI_SERVICE_URL: "not-a-url" })).toThrow(/AI_SERVICE_URL/);
  });

  it("rejects a short service token", () => {
    expect(() => parseEnv({ AI_SERVICE_TOKEN: "short" })).toThrow(/AI_SERVICE_TOKEN/);
  });

  it("rejects an unknown environment", () => {
    expect(() => parseEnv({ NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
  });

  it("rejects a non-boolean feature flag", () => {
    expect(() => parseEnv({ FEATURE_AI_BACKGROUNDS: "yes" })).toThrow(/FEATURE_AI_BACKGROUNDS/);
  });
});
