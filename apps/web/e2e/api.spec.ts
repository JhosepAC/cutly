import { Buffer } from "node:buffer";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { canvasImage } from "./support/upload";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

interface Bootstrap {
  readonly cookie: string;
  readonly csrfToken: string;
}

async function bootstrap(request: APIRequestContext): Promise<Bootstrap> {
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

test.describe("BFF API", () => {
  test("bootstrap de sesión y eliminación con PNG streameado", async ({
    page,
    request,
    baseURL,
  }) => {
    const session = await bootstrap(request);
    const image = await canvasImage(page, { width: 120, height: 80 });

    const response = await request.post("/api/v1/background-removal", {
      headers: {
        cookie: session.cookie,
        "x-csrf-token": session.csrfToken,
        origin: new URL(baseURL ?? "http://127.0.0.1:3000").origin,
        "sec-fetch-site": "same-origin",
      },
      multipart: {
        image: { name: "foto.png", mimeType: "image/png", buffer: image },
      },
    });

    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["content-type"]).toBe("image/png");
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["content-disposition"]).toBe('inline; filename="cutly-cutout.png"');
    expect(headers["x-request-id"]).toMatch(/^req_[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(headers["x-cutly-model"]).toBe("isnet-general-use");
    expect(headers["x-cutly-output-width"]).toBe("64");
    expect(headers["x-cutly-output-height"]).toBe("64");
    expect(headers["ratelimit-limit"]).toBe("10");
    expect(headers["ratelimit-remaining"]).toBe("9");

    const body = await response.body();
    expect(Array.from(body.subarray(0, 8))).toEqual(PNG_SIGNATURE);
  });

  test("rechaza mutaciones sin CSRF y desde otro origen", async ({ request }) => {
    const session = await bootstrap(request);
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

    const noCsrf = await request.post("/api/v1/background-removal", {
      headers: { cookie: session.cookie },
      multipart: { image: { name: "foto.png", mimeType: "image/png", buffer: image } },
    });
    expect(noCsrf.status()).toBe(403);
    expect((await noCsrf.json()).code).toBe("CSRF_FAILED");

    const badOrigin = await request.post("/api/v1/background-removal", {
      headers: {
        cookie: session.cookie,
        "x-csrf-token": session.csrfToken,
        origin: "https://evil.example",
      },
      multipart: { image: { name: "foto.png", mimeType: "image/png", buffer: image } },
    });
    expect(badOrigin.status()).toBe(403);
    expect((await badOrigin.json()).code).toBe("ORIGIN_NOT_ALLOWED");
  });

  test("valida formato y tamaño antes de llamar a la IA", async ({ page, request }) => {
    const session = await bootstrap(request);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');

    const unsupported = await request.post("/api/v1/background-removal", {
      headers: { cookie: session.cookie, "x-csrf-token": session.csrfToken },
      multipart: { image: { name: "x.png", mimeType: "image/png", buffer: svg } },
    });
    expect(unsupported.status()).toBe(415);
    expect((await unsupported.json()).code).toBe("UNSUPPORTED_MEDIA_TYPE");

    const tiny = await canvasImage(page, { width: 32, height: 32 });
    const dimensions = await request.post("/api/v1/background-removal", {
      headers: { cookie: session.cookie, "x-csrf-token": session.csrfToken },
      multipart: { image: { name: "tiny.png", mimeType: "image/png", buffer: tiny } },
    });
    expect(dimensions.status()).toBe(422);
    expect((await dimensions.json()).code).toBe("IMAGE_DIMENSIONS");

    const tooLarge = Buffer.alloc(4_194_305);
    const size = await request.post("/api/v1/background-removal", {
      headers: { cookie: session.cookie, "x-csrf-token": session.csrfToken },
      multipart: { image: { name: "big.png", mimeType: "image/png", buffer: tooLarge } },
    });
    expect(size.status()).toBe(413);
    expect((await size.json()).code).toBe("FILE_TOO_LARGE");
  });
});
