// @vitest-environment node
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/v1/health/route";

describe("GET /api/v1/health", () => {
  it("returns a liveness payload", async () => {
    const response = GET();
    const body = (await response.json()) as { status: string; service: string };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.status).toBe("ok");
    expect(body.service).toBe("web");
  });
});
