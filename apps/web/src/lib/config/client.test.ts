import { describe, expect, it, vi } from "vitest";
import { ConfigError, fetchAppConfig } from "@/lib/config/client";
import { defaultAppConfig } from "@/lib/config/schema";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("fetchAppConfig", () => {
  it("loads and validates the contract", async () => {
    const fetcher = vi.fn(async () => jsonResponse(defaultAppConfig)) as unknown as typeof fetch;

    await expect(fetchAppConfig({ fetcher })).resolves.toEqual(defaultAppConfig);
    expect(fetcher).toHaveBeenCalledWith(
      "/api/v1/config",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("passes the abort signal when provided", async () => {
    const fetcher = vi.fn(async () => jsonResponse(defaultAppConfig)) as unknown as typeof fetch;
    const controller = new AbortController();

    await fetchAppConfig({ fetcher, signal: controller.signal });

    expect(fetcher).toHaveBeenCalledWith(
      "/api/v1/config",
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it("reports the HTTP status on failure", async () => {
    const fetcher = vi.fn(async () => jsonResponse({}, 503)) as unknown as typeof fetch;

    await expect(fetchAppConfig({ fetcher })).rejects.toMatchObject({
      name: "ConfigError",
      status: 503,
    });
  });

  it("rejects payloads that break the contract", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ version: "2.0.0" }),
    ) as unknown as typeof fetch;

    await expect(fetchAppConfig({ fetcher })).rejects.toBeInstanceOf(ConfigError);
  });
});
