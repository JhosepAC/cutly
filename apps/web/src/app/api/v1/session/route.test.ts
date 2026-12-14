// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  createCsrfToken,
  createSession,
  verifyCsrfToken,
} from "@/lib/bff/session";

const { GET } = await import("@/app/api/v1/session/route");

const SECRET = "z".repeat(40);
const URL = "http://localhost:3000/api/v1/session";

interface SessionPayload {
  session: { cookieName: string; expiresAt: string };
  csrf: { cookieName: string; token: string };
}

describe("GET /api/v1/session", () => {
  beforeEach(() => {
    vi.stubEnv("SESSION_SECRET", SECRET);
    vi.stubEnv("CSRF_SECRET", SECRET);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("bootstraps a signed session and a CSRF token", async () => {
    const response = await GET(new Request(URL));
    const body = (await response.json()) as SessionPayload;
    const setCookie = response.headers.get("set-cookie") ?? "";

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toMatch(/^req_/);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(body.session.cookieName).toBe(SESSION_COOKIE);
    expect(body.csrf.cookieName).toBe(CSRF_COOKIE);
    expect(body.csrf.token).toContain(".");
    expect(verifyCsrfToken(body.csrf.token, SECRET)).toBe(true);
    expect(setCookie).toContain(`${SESSION_COOKIE}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain(`${CSRF_COOKIE}=`);
    expect(setCookie).toContain("SameSite=Lax");
    expect(new Date(body.session.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("reuses valid cookies without setting them again", async () => {
    const session = createSession(SECRET);
    const csrf = createCsrfToken(SECRET);
    const cookie = `${SESSION_COOKIE}=${session.value}; ${CSRF_COOKIE}=${csrf.value}`;
    const response = await GET(new Request(URL, { headers: { cookie } }));
    const body = (await response.json()) as SessionPayload;

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(body.csrf.token).toBe(csrf.value);
  });

  it("rotates a tampered session and CSRF cookie", async () => {
    const response = await GET(
      new Request(URL, {
        headers: {
          cookie: `${SESSION_COOKIE}=bad; ${CSRF_COOKIE}=bad`,
        },
      }),
    );
    const setCookie = response.headers.get("set-cookie") ?? "";
    const body = (await response.json()) as SessionPayload;

    expect(response.status).toBe(200);
    expect(setCookie).toContain(`${SESSION_COOKIE}=`);
    expect(setCookie).toContain(`${CSRF_COOKIE}=`);
    expect(verifyCsrfToken(body.csrf.token, SECRET)).toBe(true);
  });

  it("rotates CSRF when the session is valid but the token is missing", async () => {
    const session = createSession(SECRET);
    const response = await GET(
      new Request(URL, {
        headers: { cookie: `${SESSION_COOKIE}=${session.value}` },
      }),
    );
    const setCookie = response.headers.get("set-cookie") ?? "";

    expect(response.status).toBe(200);
    expect(setCookie).not.toContain(`${SESSION_COOKIE}=`);
    expect(setCookie).toContain(`${CSRF_COOKIE}=`);
  });

  it("returns problem+json when the secret is missing in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_SECRET", "");

    const response = await GET(new Request(URL));
    const body = (await response.json()) as { code: string };

    expect(response.status).toBe(500);
    expect(body.code).toBe("INTERNAL_ERROR");
  });
});
