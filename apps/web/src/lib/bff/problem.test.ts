// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ERROR_CATALOG, problemBody, problemResponse, type ErrorCode } from "@/lib/bff/problem";

const requestId = "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W";

describe("problem+json", () => {
  it("keeps the catalog stable and unique", () => {
    const codes = Object.keys(ERROR_CATALOG) as ErrorCode[];
    const slugs = new Set(codes.map((code) => ERROR_CATALOG[code].slug));

    expect(codes.length).toBeGreaterThan(10);
    expect(slugs.size).toBe(codes.length);
    for (const code of codes) {
      expect(ERROR_CATALOG[code].status).toBeGreaterThanOrEqual(400);
      expect(ERROR_CATALOG[code].status).toBeLessThanOrEqual(599);
    }
  });

  it("builds an RFC 9457 body with code, requestId and retryAfter", () => {
    const body = problemBody("RATE_LIMITED", {
      requestId,
      instance: "/api/v1/background-removal",
      retryAfter: 42,
      extra: { maxBytes: 10 },
    });

    expect(body).toMatchObject({
      type: "https://cutly.app/errors/rate-limited",
      title: "Demasiadas peticiones",
      status: 429,
      instance: "/api/v1/background-removal",
      code: "RATE_LIMITED",
      requestId,
      retryAfter: 42,
      maxBytes: 10,
    });
  });

  it("omits optional fields when not provided", () => {
    const body = problemBody("INTERNAL_ERROR", { requestId });

    expect(body).not.toHaveProperty("instance");
    expect(body).not.toHaveProperty("retryAfter");
  });

  it("serializes headers, cookies and security headers", async () => {
    const response = problemResponse("FILE_TOO_LARGE", {
      requestId,
      instance: "/api/v1/background-removal",
      extra: { maxBytes: 4_194_304 },
      headers: { "RateLimit-Remaining": "0" },
      cookies: ["cutly_sid=abc; Path=/"],
    });
    const body = (await response.json()) as { code: string; maxBytes: number };

    expect(response.status).toBe(413);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe(requestId);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("ratelimit-remaining")).toBe("0");
    expect(response.headers.get("set-cookie")).toContain("cutly_sid=abc");
    expect(body.code).toBe("FILE_TOO_LARGE");
    expect(body.maxBytes).toBe(4_194_304);
  });

  it("adds Retry-After when retryAfter is present", () => {
    const response = problemResponse("INFERENCE_TIMEOUT", {
      requestId,
      retryAfter: 5,
    });

    expect(response.status).toBe(504);
    expect(response.headers.get("retry-after")).toBe("5");
  });
});
