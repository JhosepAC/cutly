// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import {
  RATE_LIMIT_POLICY,
  RATE_LIMIT_PROGRESSION,
  consumeRateLimit,
  hashRateLimitKey,
  rateLimitHeaders,
  resetRateLimiter,
} from "@/lib/bff/rate-limit";

const secret = "r".repeat(32);
const now = 1_700_000_000_000;

function keys(session: string, ip: string) {
  return {
    session: hashRateLimitKey("session", session, secret),
    ip: hashRateLimitKey("ip", ip, secret),
  };
}

describe("rate limiting", () => {
  beforeEach(() => {
    resetRateLimiter();
  });

  it("allows ten hourly requests per session and blocks the eleventh", () => {
    for (let index = 1; index <= 10; index += 1) {
      const result = consumeRateLimit(keys("session-a", "ip-a"), now + index);
      expect(result.allowed).toBe(true);
      expect(result.limit).toBe(RATE_LIMIT_POLICY.session.hourly);
      expect(result.remaining).toBe(10 - index);
      expect(result.reset).toBeGreaterThanOrEqual(3_600);
    }

    const blocked = consumeRateLimit(keys("session-a", "ip-a"), now + 11);

    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfter).toBeGreaterThan(3_500);
    expect(blocked.limit).toBe(RATE_LIMIT_POLICY.session.hourly);
  });

  it("keeps sessions independent", () => {
    for (let index = 0; index < 10; index += 1) {
      consumeRateLimit(keys("session-a", "ip-shared"), now + index);
    }

    expect(consumeRateLimit(keys("session-a", "ip-shared"), now + 20).allowed).toBe(false);
    expect(consumeRateLimit(keys("session-b", "ip-shared"), now + 20).allowed).toBe(true);
  });

  it("enforces the IP hourly limit across sessions", () => {
    let allowed = 0;

    for (let index = 0; index < 40; index += 1) {
      const result = consumeRateLimit(keys(`session-${index}`, "ip-shared"), now + index);
      if (result.allowed) {
        allowed += 1;
      }
    }

    expect(allowed).toBe(RATE_LIMIT_POLICY.ip.hourly);
  });

  it("enforces the daily limit after several hourly windows", () => {
    for (let index = 0; index < 30; index += 1) {
      const window = Math.floor(index / 10);
      const result = consumeRateLimit(
        keys("session-daily", "ip-daily"),
        now + window * 3_600_000 + index,
      );
      expect(result.allowed).toBe(true);
    }

    const blocked = consumeRateLimit(keys("session-daily", "ip-daily"), now + 4 * 3_600_000);

    expect(blocked.allowed).toBe(false);
    expect(blocked.limit).toBe(RATE_LIMIT_POLICY.session.daily);
    expect(blocked.retryAfter).toBeGreaterThan(3_600);
  });

  it("reports both limits when both are exhausted", () => {
    for (let index = 0; index < 10; index += 1) {
      consumeRateLimit(keys("session-both", "ip-both"), now + index);
    }
    for (let index = 0; index < 20; index += 1) {
      consumeRateLimit(keys(`session-other-${index}`, "ip-both"), now + 100 + index);
    }

    const blocked = consumeRateLimit(keys("session-both", "ip-both"), now + 200);

    expect(blocked.allowed).toBe(false);
    expect(blocked.limit).toBe(RATE_LIMIT_POLICY.session.hourly);
    expect(blocked.retryAfter).toBeGreaterThanOrEqual(3_500);
  });

  it("exposes standard headers and hashes keys without the raw value", () => {
    const result = consumeRateLimit(keys("session-headers", "ip-headers"), now);
    const headers = rateLimitHeaders(result);
    const sessionKey = hashRateLimitKey("session", "raw-session", secret);

    expect(headers["RateLimit-Limit"]).toBe("10");
    expect(headers["RateLimit-Remaining"]).toBe("9");
    expect(Number(headers["RateLimit-Reset"])).toBeGreaterThan(3_500);
    expect(sessionKey).toMatch(/^session_[A-Za-z0-9_-]{43}$/);
    expect(sessionKey).not.toContain("raw-session");
    expect(hashRateLimitKey("session", "raw-session", secret)).toBe(sessionKey);
  });

  it("applies progressive penalties to repeated abuse attempts", () => {
    for (let index = 0; index < 10; index += 1) {
      const allowed = consumeRateLimit(keys("session-abuse", "ip-abuse"), now + index);
      expect(allowed.scope).toBe("none");
      expect(allowed.violations).toBe(0);
      expect(allowed.penaltySeconds).toBe(0);
    }

    const first = consumeRateLimit(keys("session-abuse", "ip-abuse"), now + 20);
    expect(first.allowed).toBe(false);
    expect(first.scope).toBe("session");
    expect(first.violations).toBe(1);
    expect(first.penaltySeconds).toBeGreaterThan(0);

    const second = consumeRateLimit(keys("session-abuse", "ip-abuse"), now + 21);
    expect(second.allowed).toBe(false);
    expect(second.scope).toBe("session");
    expect(second.violations).toBe(2);
    expect(second.penaltySeconds).toBeGreaterThan(first.penaltySeconds);
    expect(second.retryAfter).toBeGreaterThan(first.retryAfter ?? 0);

    const capped = consumeRateLimit(keys("session-abuse", "ip-abuse"), now + 22);
    expect(capped.allowed).toBe(false);
    expect(capped.violations).toBe(3);
    expect(capped.retryAfter).toBeLessThanOrEqual(90_000);
  });

  it("reports both scopes when session and IP quotas are exhausted", () => {
    for (let index = 0; index < 10; index += 1) {
      consumeRateLimit(keys("session-scope", "ip-scope"), now + index);
    }
    for (let index = 0; index < 20; index += 1) {
      consumeRateLimit(keys(`session-scope-other-${index}`, "ip-scope"), now + 100 + index);
    }

    const blocked = consumeRateLimit(keys("session-scope", "ip-scope"), now + 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.scope).toBe("both");
    expect(blocked.violations).toBe(1);
    expect(blocked.penaltySeconds).toBeGreaterThan(0);
  });

  it("decays violation strikes after the progression window", () => {
    for (let index = 0; index < 10; index += 1) {
      consumeRateLimit(keys("session-decay", "ip-decay"), now + index);
    }
    const first = consumeRateLimit(keys("session-decay", "ip-decay"), now + 20);
    expect(first.violations).toBe(1);

    const later = now + 20 + RATE_LIMIT_PROGRESSION.decayMs + 10_000;
    for (let index = 0; index < 10; index += 1) {
      const allowed = consumeRateLimit(keys("session-decay", "ip-decay"), later + index);
      expect(allowed.allowed).toBe(true);
    }
    const blockedAgain = consumeRateLimit(keys("session-decay", "ip-decay"), later + 20);
    expect(blockedAgain.allowed).toBe(false);
    expect(blockedAgain.violations).toBe(1);
  });

  it("resets the in-memory store", () => {
    for (let index = 0; index < 10; index += 1) {
      consumeRateLimit(keys("session-reset", "ip-reset"), now + index);
    }
    expect(consumeRateLimit(keys("session-reset", "ip-reset"), now + 20).allowed).toBe(false);

    resetRateLimiter();

    expect(consumeRateLimit(keys("session-reset", "ip-reset"), now + 20).allowed).toBe(true);
  });
});
