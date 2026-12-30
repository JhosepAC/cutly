// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  API_CONTENT_SECURITY_POLICY,
  SECURITY_HEADERS,
  pageContentSecurityPolicy,
  securityHeaders,
} from "@/lib/bff/security-headers";

describe("security headers", () => {
  it("returns the complete set", () => {
    const headers = securityHeaders();

    expect(headers).toEqual({ ...SECURITY_HEADERS });
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
  });

  it("returns a fresh copy that cannot mutate the constant", () => {
    const headers = securityHeaders();
    headers["X-Frame-Options"] = "SAMEORIGIN";

    expect(SECURITY_HEADERS["X-Frame-Options"]).toBe("DENY");
  });

  it("includes HSTS and the API default-deny CSP", () => {
    const headers = securityHeaders();

    expect(headers["Strict-Transport-Security"]).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Content-Security-Policy"]).toBe(API_CONTENT_SECURITY_POLICY);
    expect(headers["Content-Security-Policy"]).toContain("default-src 'none'");
    expect(headers["Permissions-Policy"]).toContain("browsing-topics=()");
  });

  it("builds a nonce-based page CSP without unsafe-eval in production or over HTTP", () => {
    const csp = pageContentSecurityPolicy({ nonce: "abc123", dev: false, https: false });

    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("img-src 'self' blob: data:");
  });

  it("allows dev eval and HTTPS upgrade only when requested", () => {
    const csp = pageContentSecurityPolicy({ nonce: "n", dev: true, https: true });

    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("upgrade-insecure-requests");
  });
});
