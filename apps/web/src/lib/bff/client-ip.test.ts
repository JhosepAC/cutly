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

  it("ignores malformed and spoofed values instead of hashing garbage", () => {
    const headers = new Headers({
      "cf-connecting-ip": "not-an-ip",
      "x-real-ip": "203.0.113.99; DROP TABLE",
      "x-forwarded-for": "evil.example, 2001:DB8::1",
    });

    expect(clientIp(headers)).toBe("2001:db8::1");
    expect(clientIp(new Headers({ "x-real-ip": "999.1.1.1" }))).toBe("unknown");
    expect(clientIp(new Headers({ "x-real-ip": "1".repeat(80) }))).toBe("unknown");
  });

  it("normalizes IPv4 ports and bracketed IPv6 addresses", () => {
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.10:443" }))).toBe("203.0.113.10");
    expect(clientIp(new Headers({ "x-real-ip": "[2001:db8::2]:8443" }))).toBe("2001:db8::2");
    expect(clientIp(new Headers({ "x-real-ip": "2001:db8::3" }))).toBe("2001:db8::3");
  });
});
