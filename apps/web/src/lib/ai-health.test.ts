// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAiService } from "@/lib/ai-health";

describe("checkAiService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports not_configured when no URL is set", async () => {
    await expect(checkAiService({ url: undefined })).resolves.toBe("not_configured");
  });

  it("reports ok when the service responds successfully", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(checkAiService({ url: "http://ai:8000" })).resolves.toBe("ok");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("http://ai:8000/health");
  });

  it("reports unavailable when the service returns an error status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

    await expect(checkAiService({ url: "http://ai:8000" })).resolves.toBe("unavailable");
  });

  it("reports unavailable when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")));

    await expect(checkAiService({ url: "http://ai:8000" })).resolves.toBe("unavailable");
  });
});
