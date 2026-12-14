// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createRequestId, isRequestId, REQUEST_ID_PATTERN } from "@/lib/bff/request-id";

describe("request IDs", () => {
  it("generates ULIDs with the request prefix", () => {
    const requestId = createRequestId(0);

    expect(requestId).toMatch(REQUEST_ID_PATTERN);
    expect(isRequestId(requestId)).toBe(true);
    expect(requestId.startsWith("req_0000000000")).toBe(true);
  });

  it("encodes the timestamp and keeps IDs unique", () => {
    const first = createRequestId(1_700_000_000_000);
    const second = createRequestId(1_700_000_000_000);

    expect(first).not.toBe(second);
    expect(first.slice(4, 14)).toBe(second.slice(4, 14));
    expect(isRequestId("req_invalid")).toBe(false);
  });
});
