import { env } from "@/lib/env";

export type AiHealth = "ok" | "unavailable" | "not_configured";

type CheckOptions = {
  url?: string | undefined;
  timeoutMs?: number;
};

export async function checkAiService({
  url = env.AI_SERVICE_URL,
  timeoutMs = 1500,
}: CheckOptions = {}): Promise<AiHealth> {
  if (!url) {
    return "not_configured";
  }

  try {
    const healthUrl = new URL("/health", url);
    const response = await fetch(healthUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok ? "ok" : "unavailable";
  } catch {
    return "unavailable";
  }
}
