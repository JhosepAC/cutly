// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE_MS,
  clearSessionCookies,
  createCsrfToken,
  createSession,
  csrfCookie,
  csrfTokensMatch,
  readCookie,
  resolveSession,
  serializeCookie,
  sessionCookie,
  secureCookiesFor,
  verifyCsrfToken,
  verifySession,
} from "@/lib/bff/session";

const secret = "s".repeat(32);
const otherSecret = "o".repeat(32);
const now = 1_700_000_000_000;

describe("anonymous session", () => {
  it("signs and verifies a session with its issue date", () => {
    const session = createSession(secret, now);

    expect(verifySession(session.value, secret, now + 1_000)).toEqual({
      id: session.id,
      issuedAt: now,
    });
    expect(session.value.split(".")).toHaveLength(3);
    expect(session.expiresAt).toBe(now + SESSION_MAX_AGE_MS);
  });

  it("rejects tampered, expired and future sessions", () => {
    const session = createSession(secret, now);

    expect(verifySession(session.value, otherSecret, now)).toBeNull();
    expect(verifySession(`${session.value}x`, secret, now)).toBeNull();
    expect(verifySession(session.value, secret, now + SESSION_MAX_AGE_MS + 1)).toBeNull();
    expect(verifySession(session.value, secret, now - 120_000)).toBeNull();
    expect(verifySession("missing-parts", secret, now)).toBeNull();
    expect(verifySession("a.not-a-number.b", secret, now)).toBeNull();
  });

  it("reuses a valid cookie and rotates invalid ones", () => {
    const session = createSession(secret, now);
    const cookie = `${SESSION_COOKIE}=${session.value}`;

    expect(resolveSession(cookie, secret, now + 10)).toMatchObject({
      isNew: false,
      session: { id: session.id },
    });
    expect(resolveSession(`${SESSION_COOKIE}=bad`, secret, now).isNew).toBe(true);
    expect(resolveSession(null, secret, now).isNew).toBe(true);
  });
});

describe("CSRF double-submit", () => {
  it("creates and verifies signed tokens", () => {
    const token = createCsrfToken(secret, now);

    expect(verifyCsrfToken(token.value, secret, now + 10)).toBe(true);
    expect(verifyCsrfToken(token.value, otherSecret, now)).toBe(false);
    expect(verifyCsrfToken(`${token.value}x`, secret, now)).toBe(false);
    expect(verifyCsrfToken(token.value, secret, now + SESSION_MAX_AGE_MS + 1)).toBe(false);
    expect(verifyCsrfToken(token.value, secret, now - 120_000)).toBe(false);
    expect(verifyCsrfToken(null, secret, now)).toBe(false);
    expect(verifyCsrfToken("a.b.c", secret, now)).toBe(false);
    expect(verifyCsrfToken("a.not-a-number.c", secret, now)).toBe(false);
  });

  it("compares cookie and header in constant time", () => {
    const token = createCsrfToken(secret, now).value;

    expect(csrfTokensMatch(token, token)).toBe(true);
    expect(csrfTokensMatch(token, `${token}x`)).toBe(false);
    expect(csrfTokensMatch(null, token)).toBe(false);
    expect(csrfTokensMatch(token, null)).toBe(false);
  });
});

describe("cookies", () => {
  it("reads cookies from a header", () => {
    const header = `a=1; ${SESSION_COOKIE}=abc; ${CSRF_COOKIE}=def ; invalid`;

    expect(readCookie(header, SESSION_COOKIE)).toBe("abc");
    expect(readCookie(header, CSRF_COOKIE)).toBe("def");
    expect(readCookie(header, "missing")).toBeNull();
    expect(readCookie(null, SESSION_COOKIE)).toBeNull();
    expect(readCookie("invalid", SESSION_COOKIE)).toBeNull();
  });

  it("serializes HttpOnly session and readable CSRF cookies", () => {
    const session = createSession(secret, now);
    const csrf = createCsrfToken(secret, now);
    const sessionHeader = sessionCookie(session, true);
    const csrfHeader = csrfCookie(csrf, false);

    expect(sessionHeader).toContain("HttpOnly");
    expect(sessionHeader).toContain("Secure");
    expect(sessionHeader).toContain("SameSite=Lax");
    expect(sessionHeader).toContain("Path=/");
    expect(sessionHeader).toContain("Max-Age=86400");
    expect(csrfHeader).not.toContain("HttpOnly");
    expect(csrfHeader).toContain(`${CSRF_COOKIE}=${csrf.value}`);
  });

  it("clears both cookies", () => {
    const cookies = clearSessionCookies(true);

    expect(cookies).toHaveLength(2);
    expect(cookies.every((cookie) => cookie.includes("Max-Age=0"))).toBe(true);
  });

  it("uses a default max age and can emit a plain cookie", () => {
    expect(serializeCookie("x", "y")).toBe("x=y; Path=/; SameSite=Lax; Max-Age=86400");
  });
});

describe("secure cookie detection", () => {
  it("detects HTTPS directly and behind a proxy", () => {
    expect(secureCookiesFor("https://cutly.app", null)).toBe(true);
    expect(secureCookiesFor("http://localhost:3000", "https")).toBe(true);
    expect(secureCookiesFor("http://localhost:3000", "http")).toBe(false);
    expect(secureCookiesFor("not-a-url", null)).toBe(false);
  });
});
