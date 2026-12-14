// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getAppOrigin, getCsrfSecret, getIpHashSalt, getSessionSecret, parseEnv } from "@/lib/env";

describe("environment", () => {
  it("parses defaults and feature flags", () => {
    const env = parseEnv({});

    expect(env.NODE_ENV).toBe("development");
    expect(env.NEXT_PUBLIC_APP_NAME).toBe("Cutly");
    expect(env.FEATURE_AI_BACKGROUNDS).toBe(false);
    expect(env.FEATURE_MANAGED_FALLBACK).toBe(false);
    expect(env.FEATURE_IDEMPOTENCY).toBe(false);
    expect(parseEnv({ FEATURE_AI_BACKGROUNDS: "true" }).FEATURE_AI_BACKGROUNDS).toBe(true);
    expect(
      parseEnv({ FEATURE_MANAGED_FALLBACK: "false", FEATURE_IDEMPOTENCY: "true" }),
    ).toMatchObject({ FEATURE_MANAGED_FALLBACK: false, FEATURE_IDEMPOTENCY: true });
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

  it("rejects invalid AI URLs and short tokens", () => {
    expect(() => parseEnv({ AI_SERVICE_URL: "not-a-url" })).toThrow(/AI_SERVICE_URL/);
    expect(() => parseEnv({ AI_SERVICE_TOKEN: "short" })).toThrow(/AI_SERVICE_TOKEN/);
  });

  it("rejects an unknown environment and non-boolean flags", () => {
    expect(() => parseEnv({ NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ FEATURE_AI_BACKGROUNDS: "yes" })).toThrow(/FEATURE_AI_BACKGROUNDS/);
  });

  it("rejects a session secret that is too short", () => {
    expect(() => parseEnv({ SESSION_SECRET: "short" })).toThrow(/SESSION_SECRET/);
  });

  it("uses the development secret outside production", () => {
    expect(getSessionSecret({}).length).toBeGreaterThanOrEqual(32);
    expect(getSessionSecret({ SESSION_SECRET: "a".repeat(40) })).toBe("a".repeat(40));
  });

  it("requires SESSION_SECRET in production", () => {
    expect(() => getSessionSecret({ NODE_ENV: "production" })).toThrow(
      /SESSION_SECRET es obligatorio/,
    );
    expect(getSessionSecret({ NODE_ENV: "production", SESSION_SECRET: "b".repeat(40) })).toBe(
      "b".repeat(40),
    );
  });

  it("falls back the CSRF secret to the session secret", () => {
    expect(getCsrfSecret({ SESSION_SECRET: "c".repeat(40) })).toBe("c".repeat(40));
    expect(getCsrfSecret({ SESSION_SECRET: "c".repeat(40), CSRF_SECRET: "d".repeat(40) })).toBe(
      "d".repeat(40),
    );
  });

  it("exposes the optional APP_ORIGIN", () => {
    expect(getAppOrigin({})).toBeUndefined();
    expect(getAppOrigin({ APP_ORIGIN: "https://cutly.app" })).toBe("https://cutly.app");
  });

  it("uses a dedicated IP hash salt when provided", () => {
    expect(getIpHashSalt({ SESSION_SECRET: "e".repeat(40) })).toBe("e".repeat(40));
    expect(getIpHashSalt({ SESSION_SECRET: "e".repeat(40), IP_HASH_SALT: "f".repeat(20) })).toBe(
      "f".repeat(20),
    );
  });
});
