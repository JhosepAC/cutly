// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { logApiEvent, sanitizeLogFields } from "@/lib/bff/log";

describe("log redaction", () => {
  it("drops PII and image fields recursively", () => {
    const safe = sanitizeLogFields({
      requestId: "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
      status: 200,
      durationMs: 12,
      clientIp: "203.0.113.10",
      filename: "foto.png",
      image: new Uint8Array([1, 2, 3]),
      nested: {
        token: "secret",
        sessionId: "abc",
        code: "OK",
        authorization: "Bearer x",
      },
      list: [{ base64: "aaaa" }, { code: "KEEP" }],
    });

    expect(safe).toEqual({
      requestId: "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
      status: 200,
      durationMs: 12,
      nested: { code: "OK" },
      list: [{}, { code: "KEEP" }],
    });
  });

  it("truncates long strings and deep structures", () => {
    const safe = sanitizeLogFields({
      detail: "x".repeat(250),
      deep: { a: { b: { c: { d: "too deep" } } } },
    });

    expect((safe.detail as string).length).toBe(201);
    expect(safe.deep).toBeTruthy();
  });

  it("drops nested sensitive keys and scrubs PII embedded in values", () => {
    const safe = sanitizeLogFields({
      requestId: "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
      rateLimitRemaining: 7,
      inputWidth: 120,
      outputWidth: 80,
      nested: {
        serviceToken: "secret-token",
        remote_ip: "203.0.113.50",
        userAgent: "Mozilla/5.0",
        safe: "ok",
      },
      contact: "escribe a persona@example.com",
      address: "visto desde 198.51.100.23",
      auth: "Bearer abc.def.ghi",
      inline: "data:image/png;base64,AAAA",
      binary: new Uint8Array([1, 2, 3]),
      deep: { list: [{ cookie: "sid=1", keep: 2 }] },
    });

    expect(safe).toEqual({
      requestId: "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
      rateLimitRemaining: 7,
      inputWidth: 120,
      outputWidth: 80,
      nested: { safe: "ok" },
      contact: "escribe a [redacted-email]",
      address: "visto desde [redacted-ip]",
      auth: "Bearer [redacted]",
      inline: "[redacted-image]",
      binary: "[binary]",
      deep: { list: [{ keep: 2 }] },
    });
  });

  it("writes one JSON line without forbidden values", () => {
    const sink = vi.fn();
    logApiEvent(
      "background_removal",
      {
        requestId: "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
        status: 200,
        clientIp: "203.0.113.11",
        durationMs: 42,
      },
      sink,
    );

    expect(sink).toHaveBeenCalledTimes(1);
    const line = sink.mock.calls[0]?.[0] as string;
    const parsed = JSON.parse(line) as Record<string, unknown>;

    expect(parsed).toMatchObject({
      level: "info",
      event: "background_removal",
      requestId: "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
      status: 200,
      durationMs: 42,
    });
    expect(line).not.toContain("203.0.113.11");
    expect(line).not.toContain("clientIp");
  });
});
