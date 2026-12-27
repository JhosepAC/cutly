// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { generateAiBackground, type GenerateAiBackgroundInput } from "@/lib/ai/backgrounds-client";
import { pngBytes } from "@/test-support/images";

const requestId = "req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W";
const options = {
  url: "http://ai.internal:8080",
  token: "token-with-16-chars",
};

const input: GenerateAiBackgroundInput = {
  prompt: "Estudio minimalista con luz cálida",
  style: "photo",
  aspectRatio: "4:5",
  requestId,
};

function successResponse(headers: Record<string, string> = {}): Response {
  return new Response(pngBytes(320, 400).slice().buffer as ArrayBuffer, {
    status: 200,
    headers: {
      "content-type": "image/png",
      "x-cutly-ai-origin": "generated",
      "x-cutly-ai-provider": "local",
      "x-cutly-ai-model": "procedural-backgrounds",
      "x-cutly-ai-model-version": "abcdef12",
      "x-cutly-ai-cost-usd": "0.0000",
      "x-cutly-ai-moderated": "true",
      ...headers,
    },
  });
}

describe("AI backgrounds client", () => {
  it("sends JSON with Bearer auth and validates the PNG and disclosure headers", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(
      successResponse({
        "x-cutly-ai-cost-usd": "0.0045",
      }),
    );

    const result = await generateAiBackground(input, { ...options, fetcher });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.width).toBe(320);
    expect(result.height).toBe(400);
    expect(result.origin).toBe("generated");
    expect(result.provider).toBe("local");
    expect(result.model).toBe("procedural-backgrounds");
    expect(result.modelVersion).toBe("abcdef12");
    expect(result.costUsd).toBe(0.0045);
    expect(result.bytes).toEqual(pngBytes(320, 400));
    expect(result.headers).toEqual({
      "X-Cutly-AI-Origin": "generated",
      "X-Cutly-AI-Provider": "local",
      "X-Cutly-AI-Model": "procedural-backgrounds",
      "X-Cutly-AI-Model-Version": "abcdef12",
      "X-Cutly-AI-Cost-Usd": "0.0045",
      "X-Cutly-AI-Moderated": "true",
    });

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://ai.internal:8080/v1/ai-backgrounds");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer token-with-16-chars",
      "Content-Type": "application/json",
      "X-Request-Id": requestId,
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      prompt: input.prompt,
      style: "photo",
      aspectRatio: "4:5",
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("sanitizes untrusted metadata headers and tolerates a missing origin", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const raw = pngBytes(120, 80).slice().buffer as ArrayBuffer;
    fetcher.mockResolvedValue(
      new Response(raw, {
        status: 200,
        headers: {
          "content-type": "image/png",
          "x-cutly-ai-moderated": "true",
          "x-cutly-ai-provider": "bad provider!",
          "x-cutly-ai-model": "m".repeat(100),
          "x-cutly-ai-model-version": "xyz",
          "x-cutly-ai-cost-usd": "not-a-number",
        },
      }),
    );

    const result = await generateAiBackground(input, { ...options, fetcher });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.provider).toBe("unknown");
      expect(result.model).toBe("unknown");
      expect(result.modelVersion).toBe("00000000");
      expect(result.costUsd).toBe(0);
      expect(result.headers["X-Cutly-AI-Cost-Usd"]).toBe("0.0000");
    }

    const capped = vi.fn<typeof fetch>();
    capped.mockResolvedValue(successResponse({ "x-cutly-ai-cost-usd": "99" }));
    const cappedResult = await generateAiBackground(input, { ...options, fetcher: capped });
    expect(cappedResult.ok && cappedResult.costUsd).toBe(1);

    const negative = vi.fn<typeof fetch>();
    negative.mockResolvedValue(successResponse({ "x-cutly-ai-cost-usd": "-1" }));
    const negativeResult = await generateAiBackground(input, { ...options, fetcher: negative });
    expect(negativeResult.ok && negativeResult.costUsd).toBe(0);
  });

  it("rejects invalid origin, missing moderation or invalid output", async () => {
    const wrongOrigin = vi.fn<typeof fetch>();
    wrongOrigin.mockResolvedValue(successResponse({ "x-cutly-ai-origin": "stock" }));
    expect(await generateAiBackground(input, { ...options, fetcher: wrongOrigin })).toMatchObject({
      ok: false,
      status: 502,
      code: "INVALID_OUTPUT",
    });

    const notModerated = vi.fn<typeof fetch>();
    notModerated.mockResolvedValue(successResponse({ "x-cutly-ai-moderated": "false" }));
    expect(await generateAiBackground(input, { ...options, fetcher: notModerated })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const notPng = vi.fn<typeof fetch>();
    notPng.mockResolvedValue(
      new Response("hola", { status: 200, headers: { "content-type": "text/plain" } }),
    );
    expect(await generateAiBackground(input, { ...options, fetcher: notPng })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const emptyBody = vi.fn<typeof fetch>();
    emptyBody.mockResolvedValue(
      new Response(null, {
        status: 200,
        headers: { "content-type": "image/png", "x-cutly-ai-moderated": "true" },
      }),
    );
    expect(await generateAiBackground(input, { ...options, fetcher: emptyBody })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const invalidPng = vi.fn<typeof fetch>();
    invalidPng.mockResolvedValue(
      new Response(new Uint8Array(40), {
        status: 200,
        headers: { "content-type": "image/png", "x-cutly-ai-moderated": "true" },
      }),
    );
    expect(await generateAiBackground(input, { ...options, fetcher: invalidPng })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const truncated = vi.fn<typeof fetch>();
    truncated.mockResolvedValue(
      new Response(new Uint8Array([0x89, 0x50]), {
        status: 200,
        headers: { "content-type": "image/png", "x-cutly-ai-moderated": "true" },
      }),
    );
    expect(await generateAiBackground(input, { ...options, fetcher: truncated })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const hugeDimensions = vi.fn<typeof fetch>();
    hugeDimensions.mockResolvedValue(
      new Response(pngBytes(5000, 80).slice().buffer as ArrayBuffer, {
        status: 200,
        headers: { "content-type": "image/png", "x-cutly-ai-moderated": "true" },
      }),
    );
    expect(
      await generateAiBackground(input, { ...options, fetcher: hugeDimensions }),
    ).toMatchObject({ ok: false, code: "INVALID_OUTPUT" });
  });

  it("maps provider statuses to public problem codes and retry hints", async () => {
    const cases: Array<{
      readonly status: number;
      readonly body?: unknown;
      readonly headers?: Record<string, string>;
      readonly expected: { readonly ok: false; readonly code: string; readonly status: number };
      readonly retryAfter?: number;
    }> = [
      {
        status: 400,
        expected: { ok: false, code: "INVALID_REQUEST", status: 400 },
      },
      {
        status: 403,
        body: { code: "FEATURE_DISABLED" },
        expected: { ok: false, code: "FEATURE_DISABLED", status: 403 },
      },
      {
        status: 403,
        expected: { ok: false, code: "PROVIDER_ERROR", status: 502 },
      },
      {
        status: 422,
        body: { code: "PROMPT_REJECTED", category: "injection" },
        expected: { ok: false, code: "PROMPT_REJECTED", status: 422 },
      },
      {
        status: 422,
        body: { code: "OTHER" },
        expected: { ok: false, code: "PROVIDER_ERROR", status: 502 },
      },
      {
        status: 503,
        body: { code: "RESOURCE_EXHAUSTED" },
        expected: { ok: false, code: "RESOURCE_EXHAUSTED", status: 503 },
      },
      {
        status: 503,
        expected: { ok: false, code: "MODEL_UNAVAILABLE", status: 503 },
        retryAfter: 7,
        headers: { "retry-after": "7" },
      },
      {
        status: 504,
        expected: { ok: false, code: "INFERENCE_TIMEOUT", status: 504 },
      },
      {
        status: 429,
        body: { retryAfter: 12 },
        expected: { ok: false, code: "PROVIDER_ERROR", status: 502 },
        retryAfter: 12,
      },
    ];

    for (const testCase of cases) {
      const fetcher = vi.fn<typeof fetch>();
      fetcher.mockResolvedValue(
        testCase.body === undefined
          ? new Response("no json", {
              status: testCase.status,
              ...(testCase.headers ? { headers: testCase.headers } : {}),
            })
          : Response.json(testCase.body, {
              status: testCase.status,
              ...(testCase.headers ? { headers: testCase.headers } : {}),
            }),
      );
      const result = await generateAiBackground(input, { ...options, fetcher });
      expect(result, JSON.stringify(testCase)).toMatchObject(testCase.expected);
      if (testCase.retryAfter !== undefined && !result.ok) {
        expect(result.retryAfter).toBe(testCase.retryAfter);
      }
      if (
        testCase.status === 422 &&
        testCase.body &&
        (testCase.body as { code?: string }).code === "PROMPT_REJECTED"
      ) {
        expect(result.ok ? undefined : result.category).toBe("injection");
      }
    }
  });

  it("retries 500/502 once and succeeds on the second attempt", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const sleep = vi.fn(async () => undefined);
    fetcher
      .mockResolvedValueOnce(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }))
      .mockResolvedValueOnce(successResponse());

    const result = await generateAiBackground(input, { ...options, fetcher, sleep });

    expect(result.ok).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(150);

    const repeated = vi.fn<typeof fetch>();
    repeated.mockResolvedValue(Response.json({ code: "PROVIDER_ERROR" }, { status: 502 }));
    const failed = await generateAiBackground(input, {
      ...options,
      fetcher: repeated,
      sleep,
    });
    expect(failed).toMatchObject({ ok: false, status: 502, code: "PROVIDER_ERROR" });
    expect(repeated).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-retryable 4xx responses", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(Response.json({ code: "PROMPT_REJECTED" }, { status: 422 }));

    await generateAiBackground(input, { ...options, fetcher });

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retries network errors and reports an unavailable service", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const sleep = vi.fn(async () => undefined);
    fetcher.mockRejectedValue(new TypeError("fetch failed"));

    const result = await generateAiBackground(input, { ...options, fetcher, sleep });

    expect(result).toMatchObject({
      ok: false,
      status: 503,
      code: "MODEL_UNAVAILABLE",
      retryAfter: 10,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("aborts an attempt that exceeds the timeout", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );

    const result = await generateAiBackground(input, {
      ...options,
      fetcher,
      attemptTimeoutMs: 5,
      timeoutMs: 100,
    });

    expect(result).toMatchObject({
      ok: false,
      status: 504,
      code: "INFERENCE_TIMEOUT",
      retryAfter: 5,
    });
  });

  it("honours an already aborted client signal", async () => {
    const fetcher = vi.fn<typeof fetch>();

    const result = await generateAiBackground(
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
      const result = await generateAiBackground(input, { url: undefined, token: undefined });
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
