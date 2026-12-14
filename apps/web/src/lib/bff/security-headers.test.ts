// @vitest-environment node
import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS, securityHeaders } from "@/lib/bff/security-headers";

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
});
