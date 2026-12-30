// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pngBytes, svgBytes } from "@/test-support/images";
import { resetRateLimiter } from "@/lib/bff/rate-limit";
import { CSRF_COOKIE, SESSION_COOKIE, createCsrfToken, createSession } from "@/lib/bff/session";

const { removeBackground } = vi.hoisted(() => ({ removeBackground: vi.fn() }));

vi.mock("@/lib/ai/client", () => ({ removeBackground }));

const { POST } = await import("@/app/api/v1/background-removal/route");

const SECRET = "s".repeat(40);
const URL = "http://localhost:3000/api/v1/background-removal";
const session = createSession(SECRET);
const csrf = createCsrfToken(SECRET);

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    cookie: `${SESSION_COOKIE}=${session.value}; ${CSRF_COOKIE}=${csrf.value}`,
    "x-csrf-token": csrf.value,
    ...extra,
  };
}

interface FormOptions {
  readonly bytes?: Uint8Array;
  readonly type?: string;
  readonly refine?: string;
  readonly maxEdge?: string;
  readonly extraField?: boolean;
  readonly secondImage?: boolean;
  readonly headers?: Record<string, string>;
}

function blobPart(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

function formRequest(options: FormOptions = {}): Request {
  const form = new FormData();
  form.append(
    "image",
    new Blob([blobPart(options.bytes ?? pngBytes(120, 80))], {
      type: options.type ?? "image/png",
    }),
    "foto.png",
  );
  if (options.secondImage) {
    form.append("image", new Blob([blobPart(pngBytes(120, 80))], { type: "image/png" }), "dos.png");
  }
  if (options.refine !== undefined) {
    form.append("refine", options.refine);
  }
  if (options.maxEdge !== undefined) {
    form.append("maxEdge", options.maxEdge);
  }
  if (options.extraField) {
    form.append("extra", "nope");
  }

  return new Request(URL, {
    method: "POST",
    headers: authHeaders(options.headers),
    body: form,
  });
}

function aiSuccess(): {
  ok: true;
  stream: ReadableStream<Uint8Array>;
  headers: Record<string, string>;
  outputWidth: number;
  outputHeight: number;
} {
  return {
    ok: true,
    stream: new Response(pngBytes(120, 80).slice().buffer as ArrayBuffer)
      .body as ReadableStream<Uint8Array>,
    headers: { "X-Cutly-Model": "isnet-general-use" },
    outputWidth: 120,
    outputHeight: 80,
  };
}

async function problem(response: Response): Promise<{
  code: string;
  status: number;
  requestId: string;
  retryAfter?: number;
  maxBytes?: number;
}> {
  return (await response.json()) as {
    code: string;
    status: number;
    requestId: string;
    retryAfter?: number;
    maxBytes?: number;
  };
}

describe("POST /api/v1/background-removal", () => {
  beforeEach(() => {
    resetRateLimiter();
    vi.stubEnv("SESSION_SECRET", SECRET);
    vi.stubEnv("CSRF_SECRET", SECRET);
    removeBackground.mockReset();
    removeBackground.mockImplementation(async () => aiSuccess());
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("streams the AI PNG with contract headers", async () => {
    const response = await POST(formRequest());
    const bytes = new Uint8Array(await response.arrayBuffer());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-disposition")).toBe('inline; filename="cutly-cutout.png"');
    expect(response.headers.get("x-request-id")).toMatch(/^req_[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(response.headers.get("x-cutly-model")).toBe("isnet-general-use");
    expect(response.headers.get("x-cutly-input-width")).toBe("120");
    expect(response.headers.get("x-cutly-input-height")).toBe("80");
    expect(response.headers.get("x-cutly-output-width")).toBe("120");
    expect(response.headers.get("x-cutly-output-height")).toBe("80");
    expect(response.headers.get("ratelimit-limit")).toBe("10");
    expect(response.headers.get("ratelimit-remaining")).toBe("9");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(bytes).toEqual(pngBytes(120, 80));
    expect(removeBackground).toHaveBeenCalledWith(
      expect.objectContaining({
        contentType: "image/png",
        maxEdge: 2048,
        refine: "auto",
        requestId: expect.stringMatching(/^req_/),
      }),
      {},
    );
  });

  it("issues a session cookie when only the CSRF cookie exists", async () => {
    const response = await POST(
      formRequest({
        headers: {
          cookie: `${CSRF_COOKIE}=${csrf.value}`,
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=`);
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  });

  it("records the configured refine and maxEdge", async () => {
    const response = await POST(formRequest({ refine: "on", maxEdge: "1024" }));

    expect(response.status).toBe(200);
    expect(removeBackground).toHaveBeenCalledWith(
      expect.objectContaining({ refine: "on", maxEdge: 1024 }),
      {},
    );
  });

  it("rejects a missing or mismatched CSRF token", async () => {
    const missing = await POST(
      new Request(URL, {
        method: "POST",
        headers: { cookie: authHeaders().cookie ?? "" },
        body: new FormData(),
      }),
    );
    expect(missing.status).toBe(403);
    expect((await problem(missing)).code).toBe("CSRF_FAILED");

    const mismatched = await POST(formRequest({ headers: { "x-csrf-token": "x".repeat(43) } }));
    expect(mismatched.status).toBe(403);
    expect((await problem(mismatched)).code).toBe("CSRF_FAILED");
  });

  it("rejects cross-site and unknown origins", async () => {
    const crossSite = await POST(
      formRequest({ headers: { origin: "http://localhost:3000", "sec-fetch-site": "cross-site" } }),
    );
    expect(crossSite.status).toBe(403);
    expect((await problem(crossSite)).code).toBe("ORIGIN_NOT_ALLOWED");

    const evil = await POST(formRequest({ headers: { origin: "https://evil.example" } }));
    expect(evil.status).toBe(403);
    expect((await problem(evil)).code).toBe("ORIGIN_NOT_ALLOWED");
  });

  it("accepts the same origin", async () => {
    const response = await POST(
      formRequest({
        headers: { origin: "http://localhost:3000", "sec-fetch-site": "same-origin" },
      }),
    );

    expect(response.status).toBe(200);
  });

  it("requires multipart and the image field", async () => {
    const notMultipart = await POST(
      new Request(URL, {
        method: "POST",
        headers: authHeaders({ "content-type": "text/plain" }),
        body: "hola",
      }),
    );
    expect(notMultipart.status).toBe(400);
    expect((await problem(notMultipart)).code).toBe("INVALID_REQUEST");

    const empty = await POST(
      new Request(URL, {
        method: "POST",
        headers: authHeaders(),
        body: new FormData(),
      }),
    );
    expect(empty.status).toBe(400);

    const extra = await POST(formRequest({ extraField: true }));
    expect(extra.status).toBe(400);

    const multiple = await POST(formRequest({ secondImage: true }));
    expect(multiple.status).toBe(400);
  });

  it("validates refine and maxEdge", async () => {
    expect((await POST(formRequest({ refine: "maybe" }))).status).toBe(400);
    expect((await POST(formRequest({ maxEdge: "100" }))).status).toBe(400);
    expect((await POST(formRequest({ maxEdge: "abc" }))).status).toBe(400);
    expect((await POST(formRequest({ maxEdge: "2049" }))).status).toBe(400);
  });

  it("rejects files over 4 MiB with maxBytes", async () => {
    const tooLarge = new Uint8Array(4_194_305);
    const response = await POST(formRequest({ bytes: tooLarge }));

    expect(response.status).toBe(413);
    const body = await problem(response);
    expect(body.code).toBe("FILE_TOO_LARGE");
    expect(body.maxBytes).toBe(4_194_304);
  });

  it("rejects unsupported formats", async () => {
    const response = await POST(formRequest({ bytes: svgBytes(), type: "image/png" }));

    expect(response.status).toBe(415);
    expect((await problem(response)).code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("rejects polyglots with trailing data and structural corruption", async () => {
    const trailing = new Uint8Array([
      ...pngBytes(120, 80),
      ...new TextEncoder().encode("<html><script>alert(1)</script></html>"),
    ]);
    const polyglot = await POST(formRequest({ bytes: trailing }));
    expect(polyglot.status).toBe(422);
    expect((await problem(polyglot)).code).toBe("IMAGE_DECODE_FAILED");

    const truncated = await POST(formRequest({ bytes: pngBytes(120, 80).subarray(0, 30) }));
    expect(truncated.status).toBe(422);
    expect((await problem(truncated)).code).toBe("IMAGE_DECODE_FAILED");
  });

  it("rejects malformed multipart boundaries and excessive parts", async () => {
    const badBoundary = await POST(
      new Request(URL, {
        method: "POST",
        headers: authHeaders({ "content-type": "multipart/form-data; boundary=bad boundary!" }),
        body: "--bad boundary!",
      }),
    );
    expect(badBoundary.status).toBe(400);
    expect((await problem(badBoundary)).code).toBe("INVALID_REQUEST");

    const boundary = "cutlyboundary";
    const parts = Array.from({ length: 20 }, (_, index) => {
      return `--${boundary}\r\nContent-Disposition: form-data; name="f${index}"\r\n\r\nv${index}\r\n`;
    });
    const tooMany = await POST(
      new Request(URL, {
        method: "POST",
        headers: authHeaders({
          "content-type": `multipart/form-data; boundary=${boundary}`,
        }),
        body: `${parts.join("")}--${boundary}--\r\n`,
      }),
    );
    expect(tooMany.status).toBe(400);
    expect((await problem(tooMany)).code).toBe("INVALID_REQUEST");
  });

  it("rejects damaged, tiny and oversized images", async () => {
    const damaged = await POST(
      formRequest({
        bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]),
      }),
    );
    expect(damaged.status).toBe(422);
    expect((await problem(damaged)).code).toBe("IMAGE_DECODE_FAILED");

    const tiny = await POST(formRequest({ bytes: pngBytes(10, 10) }));
    expect(tiny.status).toBe(422);
    expect((await problem(tiny)).code).toBe("IMAGE_DIMENSIONS");

    const oversized = await POST(formRequest({ bytes: pngBytes(3000, 100) }));
    expect(oversized.status).toBe(422);
    expect((await problem(oversized)).code).toBe("IMAGE_DIMENSIONS");
  });

  it("maps AI failures to public problem codes", async () => {
    const cases = [
      { failure: { ok: false, status: 502, code: "INVALID_OUTPUT", detail: "x" }, status: 502 },
      { failure: { ok: false, status: 502, code: "PROVIDER_ERROR", detail: "x" }, status: 502 },
      {
        failure: { ok: false, status: 503, code: "MODEL_UNAVAILABLE", detail: "x", retryAfter: 10 },
        status: 503,
        retryAfter: 10,
      },
      {
        failure: {
          ok: false,
          status: 503,
          code: "RESOURCE_EXHAUSTED",
          detail: "x",
          retryAfter: 5,
        },
        status: 503,
        retryAfter: 5,
      },
      {
        failure: { ok: false, status: 504, code: "INFERENCE_TIMEOUT", detail: "x", retryAfter: 5 },
        status: 504,
        retryAfter: 5,
      },
      { failure: { ok: false, status: 413, code: "FILE_TOO_LARGE", detail: "x" }, status: 413 },
      {
        failure: { ok: false, status: 415, code: "UNSUPPORTED_MEDIA_TYPE", detail: "x" },
        status: 415,
      },
      {
        failure: { ok: false, status: 422, code: "IMAGE_DIMENSIONS", detail: "x" },
        status: 422,
      },
    ] as const;

    for (const testCase of cases) {
      resetRateLimiter();
      removeBackground.mockResolvedValueOnce(testCase.failure);
      const response = await POST(formRequest());
      const body = await problem(response);

      expect(response.status).toBe(testCase.status);
      expect(body.code).toBe(testCase.failure.code);
      if ("retryAfter" in testCase) {
        expect(body.retryAfter).toBe(testCase.retryAfter);
        expect(response.headers.get("retry-after")).toBe(String(testCase.retryAfter));
      }
    }
  });

  it("hides internal errors behind INTERNAL_ERROR", async () => {
    removeBackground.mockRejectedValueOnce(new Error("internal stack trace"));
    const response = await POST(formRequest());
    const body = await problem(response);

    expect(response.status).toBe(500);
    expect(body.code).toBe("INTERNAL_ERROR");
    expect(response.headers.get("x-request-id")).toBe(body.requestId);
    expect(JSON.stringify(body)).not.toContain("internal stack trace");
  });

  it("ignores a client-provided request id", async () => {
    const clientId = "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W";
    const response = await POST(formRequest({ headers: { "x-request-id": clientId } }));

    expect(response.headers.get("x-request-id")).not.toBe(clientId);
    expect(response.headers.get("x-request-id")).toMatch(/^req_/);
  });

  it("logs progressive rate-limit fields without PII", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    for (let index = 0; index < 10; index += 1) {
      await POST(formRequest());
    }
    const blocked = await POST(formRequest({ headers: { "cf-connecting-ip": "203.0.113.70" } }));
    expect(blocked.status).toBe(429);

    const lines = info.mock.calls
      .map((call) => call[0])
      .filter((line): line is string => typeof line === "string");
    const parsed = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((line) => line.rateLimited === true);
    expect(parsed.length).toBeGreaterThan(0);
    const last = parsed.at(-1);
    expect(last).toMatchObject({
      rateLimited: true,
      rateLimitScope: "session",
      rateLimitViolations: 1,
      rateLimitPenaltySeconds: expect.any(Number),
    });
    expect(JSON.stringify(last)).not.toContain("203.0.113.70");
  });

  it("limits 50 concurrent requests to the session quota", async () => {
    const requests = Array.from({ length: 50 }, () => formRequest());
    const responses = await Promise.all(requests.map((request) => POST(request)));
    const statuses = responses.map((response) => response.status);

    expect(statuses.filter((status) => status === 200)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(40);
    expect(removeBackground).toHaveBeenCalledTimes(10);

    for (const response of responses.filter((item) => item.status === 429)) {
      const body = await problem(response);
      expect(body.code).toBe("RATE_LIMITED");
      expect(response.headers.get("retry-after")).toBeTruthy();
      expect(response.headers.get("ratelimit-remaining")).toBe("0");
    }
  });
});
