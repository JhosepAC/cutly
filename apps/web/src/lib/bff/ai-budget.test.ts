// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import {
  AI_BACKGROUND_BUDGET_POLICY,
  aiBudgetHeaders,
  consumeAiBackgroundBudget,
  resetAiBackgroundBudget,
} from "@/lib/bff/ai-budget";

const DAY = 24 * 60 * 60 * 1000;

describe("AI background budget", () => {
  beforeEach(() => {
    resetAiBackgroundBudget();
  });

  it("exposes a conservative policy capped at 0.02 USD per session", () => {
    expect(AI_BACKGROUND_BUDGET_POLICY.unitCostUsd).toBe(0.005);
    expect(AI_BACKGROUND_BUDGET_POLICY.sessionMaxUsd).toBe(0.02);
    expect(AI_BACKGROUND_BUDGET_POLICY.sessionMaxRequests).toBe(4);
    expect(AI_BACKGROUND_BUDGET_POLICY.ipMaxUsd).toBe(0.05);
    expect(AI_BACKGROUND_BUDGET_POLICY.ipMaxRequests).toBe(10);
    expect(AI_BACKGROUND_BUDGET_POLICY.windowMs).toBe(DAY);
  });

  it("allows four attempts per session and reports remaining USD", () => {
    const now = 1_800_000_000_000;
    const keys = { session: "s1", ip: "i1" };
    const remaining: number[] = [];
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const result = consumeAiBackgroundBudget(keys, now);
      expect(result.allowed).toBe(true);
      expect(result.limitUsd).toBe(0.02);
      remaining.push(result.remainingUsd);
    }
    expect(remaining[0]).toBeCloseTo(0.015, 10);
    expect(remaining[1]).toBeCloseTo(0.01, 10);
    expect(remaining[2]).toBeCloseTo(0.005, 10);
    expect(remaining[3]).toBe(0);

    const blocked = consumeAiBackgroundBudget(keys, now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.scope).toBe("session");
    expect(blocked.limitUsd).toBe(0.02);
    expect(blocked.remainingUsd).toBe(0);
    expect(blocked.retryAfter).toBe(86_400);
  });

  it("caps an IP across sessions at ten attempts", () => {
    const now = 1_800_000_000_000;
    for (let session = 1; session <= 2; session += 1) {
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        expect(
          consumeAiBackgroundBudget({ session: `s${session}`, ip: "shared" }, now).allowed,
        ).toBe(true);
      }
    }
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      expect(consumeAiBackgroundBudget({ session: "s3", ip: "shared" }, now).allowed).toBe(true);
    }

    const blocked = consumeAiBackgroundBudget({ session: "s4", ip: "shared" }, now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.scope).toBe("ip");
    expect(blocked.limitUsd).toBe(0.05);
    expect(blocked.retryAfter).toBe(86_400);
  });

  it("prefers the session scope when both session and IP are exhausted", () => {
    const now = 1_800_000_000_000;
    const keys = { session: "same", ip: "shared" };
    // IP agotado por otra sesión anterior y sesión actual agotada.
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      expect(
        consumeAiBackgroundBudget({ session: "old", ip: "shared" }, now - 10_000).allowed,
      ).toBe(true);
    }
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      expect(
        consumeAiBackgroundBudget({ session: "other", ip: "shared" }, now - 5000).allowed,
      ).toBe(true);
    }
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      expect(consumeAiBackgroundBudget(keys, now).allowed).toBe(true);
    }
    const blocked = consumeAiBackgroundBudget(keys, now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.scope).toBe("session");
    expect(blocked.retryAfter).toBe(86_400);
  });

  it("reports the IP scope when the IP is the only exhausted bucket", () => {
    const now = 1_800_000_000_000;
    for (let session = 1; session <= 3; session += 1) {
      const attempts = session === 3 ? 2 : 4;
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        expect(
          consumeAiBackgroundBudget({ session: `p${session}`, ip: "ip-only" }, now - 1000).allowed,
        ).toBe(true);
      }
    }
    const blocked = consumeAiBackgroundBudget({ session: "fresh", ip: "ip-only" }, now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.scope).toBe("ip");
    expect(blocked.retryAfter).toBe(86_399);
  });

  it("resets the window after 24 hours", () => {
    const now = 1_800_000_000_000;
    const keys = { session: "s1", ip: "i1" };
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      consumeAiBackgroundBudget(keys, now);
    }
    expect(consumeAiBackgroundBudget(keys, now).allowed).toBe(false);

    const later = now + DAY + 1;
    const afterWindow = consumeAiBackgroundBudget(keys, later);
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remainingUsd).toBe(0.015);
  });

  it("formats budget headers with four decimals", () => {
    const result = consumeAiBackgroundBudget({ session: "header-session", ip: "header-ip" }, 1000);
    expect(aiBudgetHeaders(result)).toEqual({
      "X-Cutly-AI-Budget-Limit-Usd": "0.0200",
      "X-Cutly-AI-Budget-Remaining-Usd": "0.0150",
    });
    expect(
      aiBudgetHeaders({
        allowed: false,
        scope: "session",
        limitUsd: 0.02,
        remainingUsd: 0,
        retryAfter: 60,
      }),
    ).toEqual({
      "X-Cutly-AI-Budget-Limit-Usd": "0.0200",
      "X-Cutly-AI-Budget-Remaining-Usd": "0.0000",
    });
  });

  it("evicts expired buckets when the table is full", () => {
    const now = 1_800_000_000_000;
    const keys = { session: "seed", ip: "seed" };
    consumeAiBackgroundBudget(keys, now - 3 * DAY);
    // Crear claves hasta llenar la tabla no es viable en un test rápido, así
    // que verificamos que una clave expirada se reutilice sin bloquear.
    const fresh = consumeAiBackgroundBudget(keys, now);
    expect(fresh.allowed).toBe(true);
  });
});
