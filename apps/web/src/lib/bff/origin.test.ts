// @vitest-environment node
import { describe, expect, it } from "vitest";
import { allowedOriginSet, checkOrigin } from "@/lib/bff/origin";

const requestUrl = "https://cutly.app/api/v1/background-removal";

describe("origin checks", () => {
  it("allows requests without Origin (non-browser clients)", () => {
    expect(
      checkOrigin({
        requestUrl,
        origin: null,
        secFetchSite: null,
        allowedOrigins: [],
      }),
    ).toEqual({ ok: true });
  });

  it("rejects cross-site fetches", () => {
    expect(
      checkOrigin({
        requestUrl,
        origin: "https://cutly.app",
        secFetchSite: "cross-site",
        allowedOrigins: [],
      }),
    ).toEqual({ ok: false, reason: "cross-site" });
  });

  it("allows the same origin and the configured APP_ORIGIN", () => {
    expect(
      checkOrigin({
        requestUrl,
        origin: "https://cutly.app",
        secFetchSite: "same-origin",
        allowedOrigins: ["https://www.cutly.app"],
      }),
    ).toEqual({ ok: true });

    expect(
      checkOrigin({
        requestUrl,
        origin: "https://www.cutly.app",
        secFetchSite: "same-site",
        allowedOrigins: ["https://www.cutly.app"],
      }),
    ).toEqual({ ok: true });
  });

  it("rejects unknown, null and malformed origins", () => {
    expect(
      checkOrigin({
        requestUrl,
        origin: "https://evil.example",
        secFetchSite: "same-origin",
        allowedOrigins: [],
      }),
    ).toEqual({ ok: false, reason: "origin" });

    expect(
      checkOrigin({
        requestUrl,
        origin: "null",
        secFetchSite: null,
        allowedOrigins: [],
      }),
    ).toEqual({ ok: false, reason: "origin" });

    expect(
      checkOrigin({
        requestUrl,
        origin: "not-a-url",
        secFetchSite: null,
        allowedOrigins: [],
      }),
    ).toEqual({ ok: false, reason: "origin" });
  });

  it("normalizes configured origins and ignores invalid values", () => {
    const origins = allowedOriginSet("https://cutly.app/path", "https://cutly.app/");

    expect(origins).toEqual(new Set(["https://cutly.app"]));
    expect(allowedOriginSet("not-a-url", "also-bad")).toEqual(new Set());
    expect(allowedOriginSet("https://cutly.app", undefined)).toEqual(
      new Set(["https://cutly.app"]),
    );
  });
});
