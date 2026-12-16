// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { removeBackground, type RemoveBackgroundInput } from "@/lib/ai/client";
import { pngBytes } from "@/test-support/images";

const requestId = "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W";
const options = {
  url: "http://ai.internal:8080",
  token: "token-with-16-chars",
};

const input: RemoveBackgroundInput = {
  bytes: pngBytes(120, 80),
  contentType: "image/png",
  maxEdge: 2048,
  refine: "auto",
  requestId,
};

function successResponse(headers: Record<string, string> = {}): Response {
  return new Response(pngBytes(120, 80).slice().buffer as ArrayBuffer, {
    status: 200,
    headers: {
      "content-type": "image/png",
      ...headers,
    },
  });
}

async function streamBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

describe("AI service client", () => {
  it("sends multipart with the service token and streams the PNG", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(
      successResponse({
        "x-cutly-model": "isnet-general-use",
        "x-cutly-model-version": "abcdef12",
        "x-cutly-inference-ms": "123",
        "x-cutly-input-width": "120",
        "x-cutly-input-height": "80",
        "x-cutly-refined": "true",
      }),
    );

    const result = await removeBackground(input, { ...options, fetcher });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.outputWidth).toBe(120);
    expect(result.outputHeight).toBe(80);
    expect(result.headers).toEqual({
      "X-Cutly-Model": "isnet-general-use",
      "X-Cutly-Model-Version": "abcdef12",
      "X-Cutly-Inference-Ms": "123",
      "X-Cutly-Input-Width": "120",
      "X-Cutly-Input-Height": "80",
      "X-Cutly-Refined": "true",
    });
    expect(await streamBytes(result.stream)).toEqual(input.bytes);

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://ai.internal:8080/v1/remove-background");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer token-with-16-chars",
    );
    expect((init?.headers as Record<string, string>)["X-Request-Id"]).toBe(requestId);
    const form = init?.body as FormData;
    expect(form.get("max_edge")).toBe("2048");
    expect(form.get("refine")).toBe("auto");
    expect(form.get("image")).toBeInstanceOf(Blob);
  });

  it("drops invalid metadata headers from the AI response", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(
      successResponse({
        "x-cutly-model": "bad model!",
        "x-cutly-model-version": "xyz",
        "x-cutly-inference-ms": "not-a-number",
        "x-cutly-refined": "yes",
      }),
    );

    const result = await removeBackground(input, { ...options, fetcher });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.headers).toEqual({});
    }
  });

  it("rejects a non-PNG content type", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(
      new Response("hola", { status: 200, headers: { "content-type": "text/plain" } }),
    );

    const result = await removeBackground(input, { ...options, fetcher });

    expect(result).toMatchObject({
      ok: false,
      status: 502,
      code: "INVALID_OUTPUT",
    });
  });

  it("rejects a response without an image body", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(
      new Response(null, { status: 200, headers: { "content-type": "image/png" } }),
    );

    const result = await removeBackground(input, { ...options, fetcher });

    expect(result).toMatchObject({ ok: false, code: "INVALID_OUTPUT" });
  });

  it("rejects invalid PNG bytes and truncated headers", async () => {
    const invalid = vi.fn<typeof fetch>();
    invalid.mockResolvedValue(
      new Response(new Uint8Array(40), {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );

    expect(await removeBackground(input, { ...options, fetcher: invalid })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const truncated = vi.fn<typeof fetch>();
    truncated.mockResolvedValue(
      new Response(new Uint8Array([0x89, 0x50]), {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );

    expect(await removeBackground(input, { ...options, fetcher: truncated })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });
  });

  it("maps AI validation errors", async () => {
    const cases: Array<{ status: number; body?: unknown; code: string }> = [
      { status: 413, code: "FILE_TOO_LARGE" },
      { status: 415, code: "UNSUPPORTED_MEDIA_TYPE" },
      { status: 422, body: { code: "IMAGE_DIMENSIONS" }, code: "IMAGE_DIMENSIONS" },
      { status: 422, body: { code: "IMAGE_DECODE_FAILED" }, code: "IMAGE_DECODE_FAILED" },
      { status: 422, body: { code: "INVALID_OUTPUT" }, code: "INVALID_OUTPUT" },
      { status: 401, code: "PROVIDER_ERROR" },
    ];

    for (const testCase of cases) {
      const fetcher = vi.fn<typeof fetch>();
      fetcher.mockResolvedValue(
        Response.json(testCase.body ?? { code: "ERROR" }, { status: testCase.status }),
      );

      const result = await removeBackground(input, { ...options, fetcher });

      expect(result).toMatchObject({ ok: false, code: testCase.code });
    }
  });

  it("maps an invalid mask from the AI service to a 502 INVALID_OUTPUT", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(Response.json({ code: "INVALID_OUTPUT" }, { status: 422 }));

    const result = await removeBackground(input, { ...options, fetcher });

    expect(result).toMatchObject({
      ok: false,
      status: 502,
      code: "INVALID_OUTPUT",
    });
  });

  it("maps unavailable and timeout responses with Retry-After", async () => {
    const saturated = vi.fn<typeof fetch>();
    saturated.mockResolvedValue(
      Response.json(
        { code: "RESOURCE_EXHAUSTED" },
        { status: 503, headers: { "retry-after": "9" } },
      ),
    );

    expect(await removeBackground(input, { ...options, fetcher: saturated })).toMatchObject({
      ok: false,
      code: "RESOURCE_EXHAUSTED",
      retryAfter: 9,
    });

    const model = vi.fn<typeof fetch>();
    model.mockResolvedValue(
      Response.json({ code: "MODEL_UNAVAILABLE", retryAfter: 7 }, { status: 503 }),
    );

    expect(await removeBackground(input, { ...options, fetcher: model })).toMatchObject({
      ok: false,
      code: "MODEL_UNAVAILABLE",
      retryAfter: 7,
    });

    const timeout = vi.fn<typeof fetch>();
    timeout.mockResolvedValue(Response.json({}, { status: 504 }));

    expect(await removeBackground(input, { ...options, fetcher: timeout })).toMatchObject({
      ok: false,
      status: 504,
      code: "INFERENCE_TIMEOUT",
      retryAfter: 5,
    });
  });

  it("retries a 500 once and returns the second response", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const sleep = vi.fn(async () => undefined);
    fetcher
      .mockResolvedValueOnce(new Response("oops", { status: 500 }))
      .mockResolvedValueOnce(successResponse());

    const result = await removeBackground(input, { ...options, fetcher, sleep });

    expect(result.ok).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("maps repeated provider errors to 502 after one retry", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const sleep = vi.fn(async () => undefined);
    fetcher.mockResolvedValue(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }));

    const result = await removeBackground(input, { ...options, fetcher, sleep });

    expect(result).toMatchObject({
      ok: false,
      status: 502,
      code: "PROVIDER_ERROR",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("retries network errors and reports an unavailable service", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const sleep = vi.fn(async () => undefined);
    fetcher.mockRejectedValue(new TypeError("fetch failed"));

    const result = await removeBackground(input, { ...options, fetcher, sleep });

    expect(result).toMatchObject({
      ok: false,
      status: 503,
      code: "MODEL_UNAVAILABLE",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("aborts an attempt that exceeds its timeout", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );

    const result = await removeBackground(input, {
      ...options,
      fetcher,
      attemptTimeoutMs: 5,
      timeoutMs: 100,
    });

    expect(result).toMatchObject({
      ok: false,
      status: 504,
      code: "INFERENCE_TIMEOUT",
    });
  });

  it("honours an already aborted client signal", async () => {
    const fetcher = vi.fn<typeof fetch>();

    const result = await removeBackground(
      { ...input, signal: AbortSignal.abort() },
      { ...options, fetcher },
    );

    expect(result).toMatchObject({ ok: false, code: "INFERENCE_TIMEOUT" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reports an unconfigured AI service", async () => {
    const originalUrl = process.env.AI_SERVICE_URL;
    const originalToken = process.env.AI_SERVICE_TOKEN;
    delete process.env.AI_SERVICE_URL;
    delete process.env.AI_SERVICE_TOKEN;

    try {
      const result = await removeBackground(input, {
        url: undefined,
        token: undefined,
      });

      expect(result).toMatchObject({
        ok: false,
        status: 503,
        code: "MODEL_UNAVAILABLE",
      });
    } finally {
      if (originalUrl === undefined) {
        delete process.env.AI_SERVICE_URL;
      } else {
        process.env.AI_SERVICE_URL = originalUrl;
      }
      if (originalToken === undefined) {
        delete process.env.AI_SERVICE_TOKEN;
      } else {
        process.env.AI_SERVICE_TOKEN = originalToken;
      }
    }
  });
});
