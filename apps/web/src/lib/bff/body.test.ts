// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBoundedBody } from "@/lib/bff/body";

function requestWithStream(chunks: Uint8Array[], fail = false): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      if (fail) {
        controller.error(new Error("boom"));
      } else {
        controller.close();
      }
    },
  });

  return new Request("http://localhost/upload", {
    method: "POST",
    body: stream,
    // @ts-expect-error: `duplex` es necesario en Node para cuerpos en stream.
    duplex: "half",
  });
}

describe("readBoundedBody", () => {
  it("reads a stream without relying on Content-Length", async () => {
    const result = await readBoundedBody(
      requestWithStream([new Uint8Array([1, 2]), new Uint8Array([3, 4, 5])]),
      10,
    );

    expect(result).toEqual({ ok: true, bytes: new Uint8Array([1, 2, 3, 4, 5]) });
  });

  it("rejects a declared Content-Length over the limit", async () => {
    const request = new Request("http://localhost/upload", {
      method: "POST",
      headers: { "content-length": "100" },
      body: new Uint8Array([1, 2, 3]),
    });

    expect(await readBoundedBody(request, 10)).toEqual({
      ok: false,
      reason: "too-large",
    });
  });

  it("rejects a body that grows past the limit", async () => {
    const result = await readBoundedBody(
      requestWithStream([new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])]),
      5,
    );

    expect(result).toEqual({ ok: false, reason: "too-large" });
  });

  it("rejects invalid Content-Length and broken streams", async () => {
    const invalidHeader = new Request("http://localhost/upload", {
      method: "POST",
      headers: { "content-length": "abc" },
      body: new Uint8Array([1]),
    });

    expect(await readBoundedBody(invalidHeader, 10)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(await readBoundedBody(requestWithStream([], true), 10)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("returns empty bytes when there is no body", async () => {
    const request = new Request("http://localhost/upload", { method: "GET" });

    expect(await readBoundedBody(request, 10)).toEqual({
      ok: true,
      bytes: new Uint8Array(0),
    });
  });
});
