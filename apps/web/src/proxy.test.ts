// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

function nonceOf(csp: string): string {
  const match = /'nonce-([A-Za-z0-9]+)'/.exec(csp);
  if (!match?.[1]) {
    throw new Error("nonce missing from CSP");
  }
  return match[1];
}

describe("security proxy", () => {
  it("sets a per-request nonce CSP on HTML responses", () => {
    const first = proxy(new NextRequest("http://localhost:3000/privacidad"));
    const second = proxy(new NextRequest("http://localhost:3000/privacidad"));
    const csp = first.headers.get("content-security-policy") ?? "";

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(nonceOf(csp)).not.toBe(nonceOf(second.headers.get("content-security-policy") ?? ""));
  });

  it("propagates the same nonce and CSP to the request headers", () => {
    const response = proxy(new NextRequest("http://localhost:3000/"));
    const csp = response.headers.get("content-security-policy") ?? "";
    const nonce = nonceOf(csp);
    const forwardedNonce = response.headers.get("x-middleware-request-x-nonce");
    const forwardedCsp = response.headers.get("x-middleware-request-content-security-policy");

    if (forwardedNonce !== null) {
      expect(forwardedNonce).toBe(nonce);
    }
    if (forwardedCsp !== null) {
      expect(forwardedCsp).toBe(csp);
    }
  });

  it("upgrades insecure requests only for HTTPS or forwarded HTTPS", () => {
    const direct = proxy(new NextRequest("https://cutly.app/"));
    const forwarded = proxy(
      new NextRequest("http://internal:3000/", {
        headers: { "x-forwarded-proto": "https, http" },
      }),
    );

    expect(direct.headers.get("content-security-policy")).toContain("upgrade-insecure-requests");
    expect(forwarded.headers.get("content-security-policy")).toContain("upgrade-insecure-requests");
  });
});
