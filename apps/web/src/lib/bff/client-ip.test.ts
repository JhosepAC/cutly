// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/bff/client-ip";

describe("clientIp", () => {
  it("prefers CF-Connecting-IP", () => {
    const headers = new Headers({
      "cf-connecting-ip": "203.0.113.10",
      "x-real-ip": "203.0.113.11",
      "x-forwarded-for": "203.0.113.12, 10.0.0.1",
    });

    expect(clientIp(headers)).toBe("203.0.113.10");
  });

  it("falls back to X-Real-IP and then the first forwarded hop", () => {
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.20" }))).toBe("203.0.113.20");
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.30, 10.0.0.1" }))).toBe(
      "203.0.113.30",
    );
  });

  it("ignores empty values", () => {
    const headers = new Headers({
      "cf-connecting-ip": "  ",
      "x-forwarded-for": " , 203.0.113.40",
    });

    expect(clientIp(headers)).toBe("203.0.113.40");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
