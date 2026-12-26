/**
 * Presupuesto de fondos IA por sesión e IP (F11).
 *
 * Es una ventana deslizante de 24 h en memoria, igual que el rate limit: en
 * varias instancias el gasto real es aproximado y se documenta así. Las claves
 * ya llegan hasheadas con HMAC; nunca guardamos IP ni ID de sesión.
 *
 * El costo unitario es conservador para el proveedor local (costo real 0):
 * reserva 0,005 USD por intento contra un tope de 0,02 USD por sesión, de modo
 * que el máximo es 4 intentos por sesión y 10 por IP (0,05 USD).
 */

export const AI_BACKGROUND_BUDGET_POLICY = {
  unitCostUsd: 0.005,
  sessionMaxUsd: 0.02,
  sessionMaxRequests: 4,
  ipMaxUsd: 0.05,
  ipMaxRequests: 10,
  windowMs: 24 * 60 * 60 * 1000,
} as const;

const MAX_KEYS = 20_000;
const buckets = new Map<string, number[]>();

export interface AiBackgroundBudgetKeys {
  readonly session: string;
  readonly ip: string;
}

export interface AiBackgroundBudgetResult {
  readonly allowed: boolean;
  readonly scope?: "session" | "ip";
  readonly limitUsd: number;
  readonly remainingUsd: number;
  readonly retryAfter?: number;
}

function prune(timestamps: number[], now: number): void {
  const threshold = now - AI_BACKGROUND_BUDGET_POLICY.windowMs;
  let index = 0;
  while (index < timestamps.length && (timestamps[index] ?? 0) < threshold) {
    index += 1;
  }
  if (index > 0) {
    timestamps.splice(0, index);
  }
}

function bucket(key: string, now: number): number[] {
  const existing = buckets.get(key);
  if (existing) {
    prune(existing, now);
    return existing;
  }
  if (buckets.size >= MAX_KEYS) {
    for (const [candidateKey, timestamps] of buckets) {
      prune(timestamps, now);
      if (timestamps.length === 0) {
        buckets.delete(candidateKey);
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
  const created: number[] = [];
  buckets.set(key, created);
  return created;
}

function retryAfterFor(timestamps: readonly number[], now: number): number {
  const oldest = timestamps[0];
  if (oldest === undefined) {
    return Math.ceil(AI_BACKGROUND_BUDGET_POLICY.windowMs / 1_000);
  }
  return Math.max(1, Math.ceil((oldest + AI_BACKGROUND_BUDGET_POLICY.windowMs - now) / 1_000));
}

/**
 * Comprueba y reserva un intento. Si se supera el tope de sesión o de IP no
 * registra nada y devuelve el ámbito que bloqueó con `retryAfter` en segundos.
 */
export function consumeAiBackgroundBudget(
  keys: AiBackgroundBudgetKeys,
  now: number = Date.now(),
): AiBackgroundBudgetResult {
  const policy = AI_BACKGROUND_BUDGET_POLICY;
  const sessionBucket = bucket(keys.session, now);
  const ipBucket = bucket(keys.ip, now);
  const sessionBlocked = sessionBucket.length >= policy.sessionMaxRequests;
  const ipBlocked = ipBucket.length >= policy.ipMaxRequests;

  if (sessionBlocked || ipBlocked) {
    if (sessionBlocked && ipBlocked) {
      const sessionRetry = retryAfterFor(sessionBucket, now);
      const ipRetry = retryAfterFor(ipBucket, now);
      return {
        allowed: false,
        scope: sessionRetry >= ipRetry ? "session" : "ip",
        limitUsd: sessionRetry >= ipRetry ? policy.sessionMaxUsd : policy.ipMaxUsd,
        remainingUsd: 0,
        retryAfter: Math.max(sessionRetry, ipRetry),
      };
    }
    if (sessionBlocked) {
      return {
        allowed: false,
        scope: "session",
        limitUsd: policy.sessionMaxUsd,
        remainingUsd: 0,
        retryAfter: retryAfterFor(sessionBucket, now),
      };
    }
    return {
      allowed: false,
      scope: "ip",
      limitUsd: policy.ipMaxUsd,
      remainingUsd: 0,
      retryAfter: retryAfterFor(ipBucket, now),
    };
  }

  sessionBucket.push(now);
  ipBucket.push(now);

  return {
    allowed: true,
    limitUsd: policy.sessionMaxUsd,
    remainingUsd: Math.min(
      Math.max(0, policy.sessionMaxUsd - sessionBucket.length * policy.unitCostUsd),
      Math.max(0, policy.ipMaxUsd - ipBucket.length * policy.unitCostUsd),
    ),
  };
}

export function aiBudgetHeaders(result: AiBackgroundBudgetResult): Record<string, string> {
  return {
    "X-Cutly-AI-Budget-Limit-Usd": result.limitUsd.toFixed(4),
    "X-Cutly-AI-Budget-Remaining-Usd": result.remainingUsd.toFixed(4),
  };
}

/** Solo para tests: vacía los contadores en memoria. */
export function resetAiBackgroundBudget(): void {
  buckets.clear();
}
