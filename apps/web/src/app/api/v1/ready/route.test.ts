// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const { checkAiService } = vi.hoisted(() => ({ checkAiService: vi.fn() }));

vi.mock("@/lib/ai-health", () => ({ checkAiService }));

const { GET } = await import("@/app/api/v1/ready/route");

describe("GET /api/v1/ready", () => {
  it("is ready when the AI service is not configured", async () => {
    checkAiService.mockResolvedValue("not_configured");

    const response = await GET();
    const body = (await response.json()) as { status: string; checks: { ai: string } };

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.checks.ai).toBe("not_configured");
  });

  it("is ready when the AI service responds", async () => {
    checkAiService.mockResolvedValue("ok");

    const response = await GET();

    expect(response.status).toBe(200);
  });

  it("returns 503 when the AI service is unavailable", async () => {
    checkAiService.mockResolvedValue("unavailable");

    const response = await GET();
    const body = (await response.json()) as { status: string };

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
  });
});
