import { expect, test, type APIRequestContext } from "@playwright/test";

const COMMON_HEADERS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
} as const;

function expectCommonHeaders(headers: Record<string, string>): void {
  for (const [name, value] of Object.entries(COMMON_HEADERS)) {
    expect(headers[name]).toBe(value);
  }
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["permissions-policy"]).toContain("geolocation=()");
  expect(headers["permissions-policy"]).toContain("browsing-topics=()");
  expect(headers["x-powered-by"]).toBeUndefined();
}

function nonceFromCsp(csp: string): string {
  const match = /'nonce-([A-Za-z0-9_-]+)'/.exec(csp);
  if (!match?.[1]) {
    throw new Error(`CSP sin nonce: ${csp}`);
  }
  return match[1];
}

async function bootstrap(request: APIRequestContext): Promise<{
  cookie: string;
  csrfToken: string;
}> {
  const response = await request.get("/api/v1/session");
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { csrf: { token: string } };
  const cookies = response
    .headersArray()
    .filter((header) => header.name.toLowerCase() === "set-cookie")
    .map((header) => header.value.split(";")[0])
    .filter((value): value is string => Boolean(value));
  return { cookie: cookies.join("; "), csrfToken: body.csrf.token };
}

test.describe("F15 · cabeceras y CSP", () => {
  test("las páginas públicas envían cabeceras de seguridad y CSP con nonce único", async ({
    request,
  }) => {
    for (const route of ["/", "/privacidad", "/terminos", "/accesibilidad"]) {
      const first = await request.get(route);
      expect(first.status()).toBe(200);
      const headers = first.headers();
      expectCommonHeaders(headers);

      const csp = headers["content-security-policy"] ?? "";
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("script-src 'self' 'nonce-");
      expect(csp).toContain("'strict-dynamic'");
      expect(csp).not.toContain("unsafe-eval");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).toContain("form-action 'self'");
      expect(csp).not.toContain("upgrade-insecure-requests");

      const nonce = nonceFromCsp(csp);
      const html = await first.text();
      expect(html).toContain(`nonce="${nonce}"`);
      expect(html).toContain("cutly-theme");

      const second = await request.get(route);
      const secondCsp = second.headers()["content-security-policy"] ?? "";
      expect(nonceFromCsp(secondCsp)).not.toBe(nonce);
    }
  });

  test("los errores 404 también reciben CSP con nonce", async ({ request }) => {
    for (const route of ["/ruta-inexistente-f15", "/robots.txt", "/sitemap.xml"]) {
      const response = await request.get(route);
      expect(response.status()).toBe(404);
      const headers = response.headers();
      expectCommonHeaders(headers);
      expect(headers["content-security-policy"]).toContain("script-src 'self' 'nonce-");
    }
  });

  test("la API usa CSP de denegación por defecto y no-store donde corresponde", async ({
    request,
  }) => {
    for (const route of ["/api/v1/health", "/api/v1/ready", "/api/v1/config"]) {
      const response = await request.get(route);
      const headers = response.headers();
      expectCommonHeaders(headers);
      expect(headers["content-security-policy"]).toBe(
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      expect(headers["cache-control"]).toBe(
        route === "/api/v1/config" ? "public, max-age=300" : "no-store",
      );
    }
  });

  test("la página de privacidad enlaza términos y no carga terceros", async ({ request }) => {
    const response = await request.get("/privacidad");
    const html = await response.text();
    expect(html).toContain('href="/terminos"');
    expect(html).toContain("privacidad@cutly.app");
    expect(html).toContain("cutly_sid");
    expect(html).toContain("cutly_csrf");
    expect(html).toContain("30 días");
    expect(html).not.toMatch(/<script[^>]+src="https?:\/\//);

    const terms = await (await request.get("/terminos")).text();
    expect(terms).toContain("Condiciones para usar Cutly");
    expect(terms).toContain('href="/privacidad"');
    expect(terms).toContain("4 MiB");
  });
});

test.describe("F15 · antiabuso", () => {
  test("el rate limit bloquea con Retry-After y penalización progresiva", async ({
    request,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:3000").origin;
    const session = await bootstrap(request);
    const spoofedIp = "198.51.100.77";

    const postOnce = () =>
      request.post("/api/v1/background-removal", {
        headers: {
          cookie: session.cookie,
          "x-csrf-token": session.csrfToken,
          origin,
          "sec-fetch-site": "same-origin",
          "x-forwarded-for": spoofedIp,
          "content-type": "application/json",
        },
        data: JSON.stringify({ probe: true }),
      });

    for (let index = 0; index < 10; index += 1) {
      const response = await postOnce();
      expect(response.status()).toBe(400);
      expect(response.headers()["ratelimit-remaining"]).toBe(String(9 - index));
    }

    const blocked = await postOnce();
    expect(blocked.status()).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers()["retry-after"])).toBeGreaterThan(3_500);
    expect(blocked.headers()["content-security-policy"]).toContain("default-src 'none'");

    const secondBlocked = await postOnce();
    expect(secondBlocked.status()).toBe(429);
    const secondRetry = Number(secondBlocked.headers()["retry-after"]);
    expect(secondRetry).toBeGreaterThan(Number(blocked.headers()["retry-after"]));
  });

  test("rechaza multipart sin boundary y cuerpos excesivos sin filtrar detalles", async ({
    request,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:3000").origin;
    const session = await bootstrap(request);
    const headers = {
      cookie: session.cookie,
      "x-csrf-token": session.csrfToken,
      origin,
      "sec-fetch-site": "same-origin",
      "x-forwarded-for": "198.51.100.78",
    };

    const noBoundary = await request.post("/api/v1/background-removal", {
      headers: { ...headers, "content-type": "multipart/form-data" },
      data: "contenido",
    });
    expect(noBoundary.status()).toBe(400);
    expect((await noBoundary.json()).code).toBe("INVALID_REQUEST");

    const huge = await request.post("/api/v1/background-removal", {
      headers: { ...headers, "content-type": "multipart/form-data; boundary=cutly" },
      data: "x".repeat(4_300_000),
    });
    expect(huge.status()).toBe(413);
    expect((await huge.json()).code).toBe("FILE_TOO_LARGE");
  });
});
