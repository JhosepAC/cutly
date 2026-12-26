import { describe, expect, it, vi } from "vitest";
import {
  aiBackgroundObjectUrl,
  fetchCsrfToken,
  requestAiBackground,
} from "@/lib/ai/backgrounds-api";
import { pngBytes } from "@/test-support/images";

const CSRF = "csrf-token-0123456789abcdef";

function sessionResponse(token = CSRF): Response {
  return Response.json({ csrf: { token } });
}

function pngResponse(headers: Record<string, string> = {}): Response {
  return new Response(pngBytes(320, 400).slice().buffer as ArrayBuffer, {
    status: 200,
    headers: {
      "content-type": "image/png",
      "x-cutly-ai-disclosure": "generated-by-ai",
      "x-cutly-ai-provider": "local",
      "x-cutly-ai-model": "procedural-backgrounds",
      "x-cutly-ai-model-version": "abcdef12",
      "x-cutly-ai-cost-usd": "0.0000",
      ...headers,
    },
  });
}

function apiFetcher(postResponse: () => Promise<Response> | Response) {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockImplementation(async (input) => {
    const url = String(input);
    if (url === "/api/v1/session") {
      return sessionResponse();
    }
    return postResponse();
  });
  return fetcher;
}

const request = {
  prompt: "Estudio minimalista con luz cálida",
  style: "photo" as const,
  aspectRatio: "4:5" as const,
};

describe("browser AI backgrounds API client", () => {
  it("fetches the CSRF token and validates the session payload", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValueOnce(sessionResponse());
    expect(await fetchCsrfToken(fetcher)).toBe(CSRF);
    expect(fetcher).toHaveBeenCalledWith(
      "/api/v1/session",
      expect.objectContaining({ method: "GET", credentials: "same-origin" }),
    );

    const failed = vi.fn<typeof fetch>();
    failed.mockResolvedValueOnce(new Response("no", { status: 500 }));
    await expect(fetchCsrfToken(failed)).rejects.toThrow("500");

    const missing = vi.fn<typeof fetch>();
    missing.mockResolvedValueOnce(Response.json({ csrf: {} }));
    await expect(fetchCsrfToken(missing)).rejects.toThrow("token CSRF");

    const short = vi.fn<typeof fetch>();
    short.mockResolvedValueOnce(sessionResponse("short"));
    await expect(fetchCsrfToken(short)).rejects.toThrow("token CSRF");
  });

  it("requests a background with CSRF, consent and disclosure metadata", async () => {
    const fetcher = apiFetcher(() => pngResponse({ "x-cutly-ai-cost-usd": "0.0030" }));

    const result = await requestAiBackground({ ...request, fetcher });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.width).toBe(320);
    expect(result.height).toBe(400);
    expect(result.provider).toBe("local");
    expect(result.model).toBe("procedural-backgrounds");
    expect(result.modelVersion).toBe("abcdef12");
    expect(result.costUsd).toBe(0.003);
    expect(result.disclosure).toBe("generated-by-ai");
    expect(result.bytes).toEqual(pngBytes(320, 400));

    expect(fetcher).toHaveBeenCalledTimes(2);
    const [url, init] = fetcher.mock.calls[1] ?? [];
    expect(String(url)).toBe("/api/v1/ai-backgrounds");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("same-origin");
    expect(init?.headers).toMatchObject({
      "Content-Type": "application/json",
      "X-CSRF-Token": CSRF,
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      prompt: request.prompt,
      style: "photo",
      aspectRatio: "4:5",
      consent: true,
    });
  });

  it("sanitizes disclosure metadata from the BFF response", async () => {
    const fetcher = apiFetcher(() =>
      pngResponse({
        "x-cutly-ai-provider": "bad provider!",
        "x-cutly-ai-model": "x".repeat(80),
        "x-cutly-ai-model-version": "nope",
        "x-cutly-ai-cost-usd": "nan",
      }),
    );
    const result = await requestAiBackground({ ...request, fetcher });
    expect(result.ok && result.provider).toBe("unknown");
    expect(result.ok && result.model).toBe("unknown");
    expect(result.ok && result.modelVersion).toBe("00000000");
    expect(result.ok && result.costUsd).toBe(0);

    const capped = apiFetcher(() => pngResponse({ "x-cutly-ai-cost-usd": "9" }));
    const cappedResult = await requestAiBackground({ ...request, fetcher: capped });
    expect(cappedResult.ok && cappedResult.costUsd).toBe(1);

    const negative = apiFetcher(() => pngResponse({ "x-cutly-ai-cost-usd": "-0.5" }));
    const negativeResult = await requestAiBackground({ ...request, fetcher: negative });
    expect(negativeResult.ok && negativeResult.costUsd).toBe(0);
  });

  it("maps problem+json errors to public codes", async () => {
    const cases: Array<{
      readonly status: number;
      readonly body?: unknown;
      readonly headers?: Record<string, string>;
      readonly expected: { readonly ok: false; readonly code: string };
      readonly retryAfter?: number;
      readonly category?: string;
    }> = [
      {
        status: 429,
        body: { code: "BUDGET_EXCEEDED", detail: "Tope alcanzado" },
        expected: { ok: false, code: "BUDGET_EXCEEDED" },
      },
      {
        status: 429,
        body: { code: "RATE_LIMITED", detail: "Espera" },
        headers: { "retry-after": "30" },
        expected: { ok: false, code: "RATE_LIMITED" },
        retryAfter: 30,
      },
      {
        status: 429,
        body: { code: "RATE_LIMITED", retryAfter: 12 },
        expected: { ok: false, code: "RATE_LIMITED" },
        retryAfter: 12,
      },
      {
        status: 429,
        body: { code: "SOMETHING" },
        expected: { ok: false, code: "RATE_LIMITED" },
      },
      {
        status: 403,
        body: { code: "FEATURE_DISABLED", detail: "Apagado" },
        expected: { ok: false, code: "FEATURE_DISABLED" },
      },
      {
        status: 403,
        body: { code: "CONSENT_REQUIRED", detail: "Acepta el aviso" },
        expected: { ok: false, code: "CONSENT_REQUIRED" },
      },
      {
        status: 403,
        body: { code: "OTHER" },
        expected: { ok: false, code: "FEATURE_DISABLED" },
      },
      {
        status: 422,
        body: { code: "PROMPT_REJECTED", detail: "Infringe la política", category: "safety" },
        expected: { ok: false, code: "PROMPT_REJECTED" },
        category: "safety",
      },
      {
        status: 504,
        body: { code: "INFERENCE_TIMEOUT", detail: "Tardó demasiado" },
        expected: { ok: false, code: "INFERENCE_TIMEOUT" },
      },
      {
        status: 503,
        body: { code: "MODEL_UNAVAILABLE", detail: "Sin servicio" },
        expected: { ok: false, code: "MODEL_UNAVAILABLE" },
      },
      {
        status: 502,
        body: { code: "PROVIDER_ERROR", detail: "Fallo" },
        expected: { ok: false, code: "PROVIDER_ERROR" },
      },
      {
        status: 400,
        body: { code: "INVALID_REQUEST", detail: "Datos" },
        expected: { ok: false, code: "INVALID_REQUEST" },
      },
      {
        status: 500,
        expected: { ok: false, code: "PROVIDER_ERROR" },
      },
    ];

    for (const testCase of cases) {
      const fetcher = apiFetcher(() =>
        testCase.body === undefined
          ? new Response("not json", {
              status: testCase.status,
              ...(testCase.headers ? { headers: testCase.headers } : {}),
            })
          : Response.json(testCase.body, {
              status: testCase.status,
              ...(testCase.headers ? { headers: testCase.headers } : {}),
            }),
      );
      const result = await requestAiBackground({ ...request, fetcher });
      expect(result, JSON.stringify(testCase)).toMatchObject(testCase.expected);
      if (!result.ok) {
        expect(result.status).toBe(testCase.status);
        if (testCase.retryAfter !== undefined) {
          expect(result.retryAfter).toBe(testCase.retryAfter);
        }
        if (testCase.category !== undefined) {
          expect(result.category).toBe(testCase.category);
        }
      }
    }
  });

  it("uses a fallback detail when the error body is empty or not JSON", async () => {
    const fetcher = apiFetcher(() => new Response("", { status: 502 }));
    const result = await requestAiBackground({ ...request, fetcher });
    expect(result).toMatchObject({
      ok: false,
      code: "PROVIDER_ERROR",
      detail: "No pudimos generar el fondo. Inténtalo de nuevo.",
    });
  });

  it("rejects responses without PNG content type or AI disclosure", async () => {
    const wrongType = apiFetcher(
      () => new Response("hola", { status: 200, headers: { "content-type": "text/plain" } }),
    );
    expect(await requestAiBackground({ ...request, fetcher: wrongType })).toMatchObject({
      ok: false,
      status: 502,
      code: "INVALID_OUTPUT",
    });

    const missingDisclosure = apiFetcher(() => pngResponse({ "x-cutly-ai-disclosure": "stock" }));
    expect(await requestAiBackground({ ...request, fetcher: missingDisclosure })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const invalidPng = apiFetcher(
      () =>
        new Response(new Uint8Array(40), {
          status: 200,
          headers: {
            "content-type": "image/png",
            "x-cutly-ai-disclosure": "generated-by-ai",
          },
        }),
    );
    expect(await requestAiBackground({ ...request, fetcher: invalidPng })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const truncated = apiFetcher(
      () =>
        new Response(new Uint8Array([0x89, 0x50]), {
          status: 200,
          headers: {
            "content-type": "image/png",
            "x-cutly-ai-disclosure": "generated-by-ai",
          },
        }),
    );
    expect(await requestAiBackground({ ...request, fetcher: truncated })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });

    const huge = apiFetcher(() =>
      pngResponse()
        .arrayBuffer()
        .then((buffer) => {
          // PNG con dimensiones fuera de rango.
          const bytes = new Uint8Array(buffer);
          bytes[16] = 0x10;
          bytes[17] = 0x00;
          bytes[18] = 0x00;
          bytes[19] = 0x00;
          return new Response(bytes.buffer as ArrayBuffer, {
            status: 200,
            headers: {
              "content-type": "image/png",
              "x-cutly-ai-disclosure": "generated-by-ai",
            },
          });
        }),
    );
    expect(await requestAiBackground({ ...request, fetcher: huge })).toMatchObject({
      ok: false,
      code: "INVALID_OUTPUT",
    });
  });

  it("reports a session failure as unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(new Response("no", { status: 503 }));
    expect(await requestAiBackground({ ...request, fetcher })).toMatchObject({
      ok: false,
      status: 503,
      code: "MODEL_UNAVAILABLE",
    });
  });

  it("reports network failures as unavailable", async () => {
    const sessionFetcher = vi.fn<typeof fetch>();
    sessionFetcher.mockResolvedValueOnce(sessionResponse());
    sessionFetcher.mockRejectedValueOnce(new TypeError("offline"));
    expect(await requestAiBackground({ ...request, fetcher: sessionFetcher })).toMatchObject({
      ok: false,
      status: 503,
      code: "MODEL_UNAVAILABLE",
    });
  });

  it("propagates AbortError on cancellation before and during the request", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      requestAiBackground({ ...request, fetcher, signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).not.toHaveBeenCalled();

    // Cancelación durante GET de sesión.
    const sessionAbort = new AbortController();
    const sessionFetcher = vi.fn<typeof fetch>();
    sessionFetcher.mockImplementation(async () => {
      sessionAbort.abort();
      throw new DOMException("aborted", "AbortError");
    });
    await expect(
      requestAiBackground({
        ...request,
        fetcher: sessionFetcher,
        signal: sessionAbort.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });

    // Cancelación durante POST.
    const postAbort = new AbortController();
    const postFetcher = vi.fn<typeof fetch>();
    postFetcher.mockImplementation(async (input) => {
      if (String(input) === "/api/v1/session") {
        return sessionResponse();
      }
      postAbort.abort();
      throw new DOMException("aborted", "AbortError");
    });
    await expect(
      requestAiBackground({ ...request, fetcher: postFetcher, signal: postAbort.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("creates object URLs or data URLs for the generated PNG", () => {
    const bytes = pngBytes(320, 400);
    const original = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    try {
      const create = vi.fn(() => "blob:mock");
      Object.defineProperty(URL, "createObjectURL", {
        value: create,
        configurable: true,
        writable: true,
      });
      expect(aiBackgroundObjectUrl(bytes)).toBe("blob:mock");
      expect(create).toHaveBeenCalledTimes(1);

      Object.defineProperty(URL, "createObjectURL", {
        value: undefined,
        configurable: true,
        writable: true,
      });
      const large = new Uint8Array(70_000);
      large.fill(65);
      const url = aiBackgroundObjectUrl(large);
      expect(url.startsWith("data:image/png;base64,")).toBe(true);
      expect(atob(url.slice("data:image/png;base64,".length)).length).toBe(70_000);
    } finally {
      if (original) {
        Object.defineProperty(URL, "createObjectURL", original);
      } else {
        delete (URL as unknown as { createObjectURL?: unknown }).createObjectURL;
      }
    }
  });
});
