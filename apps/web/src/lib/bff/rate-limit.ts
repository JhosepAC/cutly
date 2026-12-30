/**
 * Rate limiting en memoria del BFF (F07).
 *
 * Ventana deslizante por sesión e IP, con límites horarios y diarios. Sin Redis
 * el contador vive en cada instancia; se documenta como **aproximado** (el MVP
 * puede tener varias instancias de Vercel). Las claves se hashean con HMAC-SHA256
 * y nunca contienen la IP ni el ID de sesión en claro.
 */

import { createHmac } from "node:crypto";

export const RATE_LIMIT_POLICY = {
  session: { hourly: 10, daily: 30 },
  ip: { hourly: 30, daily: 100 },
} as const;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MAX_KEYS = 20_000;
export const RATE_LIMIT_PROGRESSION = {
  basePenaltySeconds: 60,
  maxPenaltySeconds: 3_600,
  decayMs: HOUR_MS,
  maxTotalRetrySeconds: 90_000,
} as const;

const buckets = new Map<string, number[]>();

interface ViolationRecord {
  count: number;
  lastAt: number;
}

const violations = new Map<string, ViolationRecord>();

export interface RateLimitKeys {
  readonly session: string;
  readonly ip: string;
}

export type RateLimitScope = "none" | "session" | "ip" | "both";

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  readonly reset: number;
  readonly retryAfter?: number;
  readonly scope: RateLimitScope;
  readonly violations: number;
  readonly penaltySeconds: number;
}

export function hashRateLimitKey(scope: string, value: string, secret: string): string {
  return `${scope}_${createHmac("sha256", secret).update(value).digest("base64url")}`;
}

function prune(timestamps: number[], now: number): void {
  const threshold = now - DAY_MS;
  let index = 0;

  while (index < timestamps.length) {
    const timestamp = timestamps[index];
    if (timestamp === undefined || timestamp >= threshold) {
      break;
    }
    index += 1;
  }

  if (index > 0) {
    timestamps.splice(0, index);
  }
}

function evictIfNeeded(now: number): void {
  if (buckets.size < MAX_KEYS) {
    return;
  }

  for (const [key, timestamps] of buckets) {
    prune(timestamps, now);
    if (timestamps.length === 0) {
      buckets.delete(key);
    }
  }

  while (buckets.size >= MAX_KEYS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    buckets.delete(oldest);
  }
}

function bucket(key: string, now: number): number[] {
  const existing = buckets.get(key);
  if (existing) {
    prune(existing, now);
    return existing;
  }

  evictIfNeeded(now);
  const created: number[] = [];
  buckets.set(key, created);
  return created;
}

function evictViolationsIfNeeded(now: number): void {
  if (violations.size < MAX_KEYS) {
    return;
  }
  for (const [key, record] of violations) {
    if (now - record.lastAt > RATE_LIMIT_PROGRESSION.decayMs) {
      violations.delete(key);
    }
  }
  while (violations.size >= MAX_KEYS) {
    const oldest = violations.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    violations.delete(oldest);
  }
}

function recordViolation(key: string, now: number): { count: number; penaltySeconds: number } {
  const existing = violations.get(key);
  const fresh =
    existing && now - existing.lastAt <= RATE_LIMIT_PROGRESSION.decayMs ? existing.count + 1 : 1;
  evictViolationsIfNeeded(now);
  violations.set(key, { count: fresh, lastAt: now });
  return {
    count: fresh,
    penaltySeconds: Math.min(
      fresh * RATE_LIMIT_PROGRESSION.basePenaltySeconds,
      RATE_LIMIT_PROGRESSION.maxPenaltySeconds,
    ),
  };
}

function withScope(
  result: RateLimitResult,
  scope: RateLimitScope,
  violationsCount: number,
  penaltySeconds: number,
): RateLimitResult {
  if (!result.allowed) {
    const baseRetry = result.retryAfter ?? 0;
    const retryAfter = Math.min(
      baseRetry + penaltySeconds,
      RATE_LIMIT_PROGRESSION.maxTotalRetrySeconds,
    );
    return {
      ...result,
      reset: retryAfter,
      retryAfter,
      scope,
      violations: violationsCount,
      penaltySeconds,
    };
  }
  return { ...result, scope, violations: violationsCount, penaltySeconds };
}

interface WindowCounts {
  readonly hourly: number;
  readonly daily: number;
  readonly dailyStart: number;
}

function countWindow(timestamps: number[], now: number): WindowCounts {
  const hourThreshold = now - HOUR_MS;
  const dayThreshold = now - DAY_MS;
  let hourly = 0;
  let daily = 0;
  let dailyStart = timestamps.length;

  for (let index = 0; index < timestamps.length; index += 1) {
    const timestamp = timestamps[index];
    if (timestamp === undefined) {
      continue;
    }
    if (timestamp >= dayThreshold) {
      daily += 1;
      if (dailyStart === timestamps.length) {
        dailyStart = index;
      }
    }
    if (timestamp >= hourThreshold) {
      hourly += 1;
    }
  }

  return { hourly, daily, dailyStart };
}

function windowReset(timestamp: number | undefined, windowMs: number, now: number): number {
  if (timestamp === undefined) {
    return Math.ceil(windowMs / 1_000);
  }

  return Math.max(1, Math.ceil((timestamp + windowMs - now) / 1_000));
}

function firstInWindow(timestamps: number[], now: number, windowMs: number): number | undefined {
  const threshold = now - windowMs;
  for (const timestamp of timestamps) {
    if (timestamp >= threshold) {
      return timestamp;
    }
  }

  return undefined;
}

interface Candidate {
  readonly limit: number;
  readonly remaining: number;
  readonly reset: number;
}

type BlockResult = Pick<
  RateLimitResult,
  "allowed" | "limit" | "remaining" | "reset" | "retryAfter"
>;

function blockFor(
  timestamps: number[],
  now: number,
  hourlyLimit: number,
  dailyLimit: number,
): BlockResult | null {
  const counts = countWindow(timestamps, now);
  const hourlyBlocked = counts.hourly >= hourlyLimit;
  const dailyBlocked = counts.daily >= dailyLimit;

  if (!hourlyBlocked && !dailyBlocked) {
    return null;
  }

  const hourlyReset = windowReset(firstInWindow(timestamps, now, HOUR_MS), HOUR_MS, now);
  const dailyIndex = counts.dailyStart + Math.max(0, counts.daily - dailyLimit);
  const dailyReset = windowReset(timestamps[dailyIndex], DAY_MS, now);

  const retryAfter =
    hourlyBlocked && dailyBlocked
      ? Math.max(hourlyReset, dailyReset)
      : hourlyBlocked
        ? hourlyReset
        : dailyReset;

  return {
    allowed: false,
    limit: hourlyBlocked ? hourlyLimit : dailyLimit,
    remaining: 0,
    reset: retryAfter,
    retryAfter,
  };
}

interface WindowSpec {
  readonly timestamps: number[];
  readonly limit: number;
  readonly windowMs: number;
  readonly daily: boolean;
}

function bestCandidate(specs: readonly WindowSpec[], now: number): Candidate {
  let best: Candidate = {
    limit: specs[0]?.limit ?? 1,
    remaining: Number.MAX_SAFE_INTEGER,
    reset: Math.ceil((specs[0]?.windowMs ?? HOUR_MS) / 1_000),
  };

  for (const spec of specs) {
    const counts = countWindow(spec.timestamps, now);
    const count = spec.daily ? counts.daily : counts.hourly;
    const remaining = Math.max(0, spec.limit - count);

    if (remaining < best.remaining) {
      best = {
        limit: spec.limit,
        remaining,
        reset: windowReset(firstInWindow(spec.timestamps, now, spec.windowMs), spec.windowMs, now),
      };
    }
  }

  return best;
}

/**
 * Comprueba y registra una petición. Es atómico dentro del proceso: las
 * llamadas concurrentes de JavaScript no intercalan la comprobación y el push.
 */
export function consumeRateLimit(keys: RateLimitKeys, now: number = Date.now()): RateLimitResult {
  const sessionBucket = bucket(keys.session, now);
  const ipBucket = bucket(keys.ip, now);

  const sessionBlock = blockFor(
    sessionBucket,
    now,
    RATE_LIMIT_POLICY.session.hourly,
    RATE_LIMIT_POLICY.session.daily,
  );
  const ipBlock = blockFor(ipBucket, now, RATE_LIMIT_POLICY.ip.hourly, RATE_LIMIT_POLICY.ip.daily);

  if (sessionBlock || ipBlock) {
    const sessionViolation = sessionBlock ? recordViolation(keys.session, now) : null;
    const ipViolation = ipBlock ? recordViolation(keys.ip, now) : null;
    const violationsCount = Math.max(sessionViolation?.count ?? 0, ipViolation?.count ?? 0);
    const penaltySeconds = Math.max(
      sessionViolation?.penaltySeconds ?? 0,
      ipViolation?.penaltySeconds ?? 0,
    );
    const scope: RateLimitScope =
      sessionBlock && ipBlock ? "both" : sessionBlock ? "session" : "ip";
    const chosen: BlockResult =
      sessionBlock && ipBlock
        ? (sessionBlock.retryAfter ?? 0) >= (ipBlock.retryAfter ?? 0)
          ? sessionBlock
          : ipBlock
        : sessionBlock
          ? sessionBlock
          : (ipBlock as BlockResult);
    return withScope(
      {
        ...chosen,
        allowed: false,
        remaining: 0,
        scope: "none",
        violations: violationsCount,
        penaltySeconds,
      },
      scope,
      violationsCount,
      penaltySeconds,
    );
  }

  sessionBucket.push(now);
  ipBucket.push(now);

  return withScope(
    {
      allowed: true,
      ...bestCandidate(
        [
          {
            timestamps: sessionBucket,
            limit: RATE_LIMIT_POLICY.session.hourly,
            windowMs: HOUR_MS,
            daily: false,
          },
          {
            timestamps: sessionBucket,
            limit: RATE_LIMIT_POLICY.session.daily,
            windowMs: DAY_MS,
            daily: true,
          },
          {
            timestamps: ipBucket,
            limit: RATE_LIMIT_POLICY.ip.hourly,
            windowMs: HOUR_MS,
            daily: false,
          },
          {
            timestamps: ipBucket,
            limit: RATE_LIMIT_POLICY.ip.daily,
            windowMs: DAY_MS,
            daily: true,
          },
        ],
        now,
      ),
      scope: "none",
      violations: 0,
      penaltySeconds: 0,
    },
    "none",
    0,
    0,
  );
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "RateLimit-Limit": String(result.limit),
    "RateLimit-Remaining": String(result.remaining),
    "RateLimit-Reset": String(result.reset),
  };
}

/** Solo para tests: vacía los contadores en memoria. */
export function resetRateLimiter(): void {
  buckets.clear();
  violations.clear();
}
