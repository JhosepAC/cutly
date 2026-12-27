/**
 * Servicio de IA mock para los E2E del BFF (F07/F08/F11).
 *
 * - `POST /v1/remove-background` (F07): Bearer + multipart, PNG RGBA 64×64.
 * - `POST /v1/ai-backgrounds` (F11): Bearer + JSON breve, PNG con metadatos de
 *   origen/divulgación y dimensiones según el aspect ratio.
 * - `POST /__control` (solo E2E): cambia el modo del generador de fondos
 *   (`ok`, `error`, `timeout`, `invalid-output`, `slow`).
 */

import { createServer } from "node:http";
import { deflateSync } from "node:zlib";

const CUTOUT_WIDTH = 64;
const CUTOUT_HEIGHT = 64;
const PORT = Number(process.env.AI_MOCK_PORT ?? 4010);
const TOKEN = process.env.AI_SERVICE_TOKEN ?? "dev-token-change-me-1234";

const BACKGROUND_DIMENSIONS = {
  "1:1": [256, 256],
  "4:3": [320, 240],
  "3:4": [240, 320],
  "16:9": [320, 180],
  "9:16": [180, 320],
  "4:5": [240, 300],
};
const BACKGROUND_STYLES = new Set(["photo", "illustration", "minimal", "abstract"]);
const CONTROL_MODES = new Set(["ok", "error", "timeout", "invalid-output", "slow"]);

let backgroundMode = "ok";
let backgroundDelayMs = 1200;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);

  return Buffer.concat([length, typeBuffer, data, crc]);
}

function pngWith(width, height, pixelAt) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixelAt(x, y);
      const offset = row + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const CUTOUT = pngWith(CUTOUT_WIDTH, CUTOUT_HEIGHT, (x, y) => {
  const inside = x > 16 && x < 48 && y > 16 && y < 48;
  return inside ? [11, 15, 20, 255] : [198, 242, 78, 255];
});

const BACKGROUND_CACHE = new Map();

function backgroundPng(aspectRatio) {
  const cached = BACKGROUND_CACHE.get(aspectRatio);
  if (cached) {
    return cached;
  }
  const [width, height] = BACKGROUND_DIMENSIONS[aspectRatio] ?? BACKGROUND_DIMENSIONS["4:5"];
  const bytes = pngWith(width, height, (x, y) => {
    const t = (x / width + y / height) / 2;
    const center =
      Math.abs(x - width / 2) < width * 0.18 && Math.abs(y - height / 2) < height * 0.18;
    if (center) {
      return [250, 214, 170, 255];
    }
    return [
      Math.round(40 + 150 * t),
      Math.round(70 + 110 * (1 - t)),
      Math.round(120 + 80 * t),
      255,
    ];
  });
  BACKGROUND_CACHE.set(aspectRatio, bytes);
  return bytes;
}

function json(response, status, payload, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json", ...headers });
  response.end(JSON.stringify(payload));
}

function problem(status, code, retryAfter) {
  return {
    type: `https://cutly.app/errors/${code.toLowerCase()}`,
    title: code,
    status,
    code,
    ...(retryAfter === undefined ? {} : { retryAfter }),
  };
}

function problemResponse(response, status, code, retryAfter) {
  const headers = retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) };
  json(response, status, problem(status, code, retryAfter), headers);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let rejected = false;
    request.on("data", (chunk) => {
      if (rejected) {
        return;
      }
      total += chunk.length;
      if (total > limit) {
        rejected = true;
        reject(Object.assign(new Error("too large"), { code: "TOO_LARGE" }));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (!rejected) {
        resolve(Buffer.concat(chunks));
      }
    });
    request.on("error", (error) => {
      if (!rejected) {
        reject(error);
      }
    });
  });
}

function parseBackgroundRequest(raw) {
  let payload;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    return { error: "El JSON está mal formado." };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { error: "El cuerpo debe ser un objeto JSON." };
  }
  for (const key of Object.keys(payload)) {
    if (!["prompt", "style", "aspectRatio"].includes(key)) {
      return { error: "La petición contiene campos no permitidos." };
    }
  }
  if (typeof payload.prompt !== "string") {
    return { error: 'Falta el campo obligatorio "prompt".' };
  }
  const prompt = payload.prompt.trim();
  if (prompt.length < 3 || prompt.length > 300) {
    return { error: "El prompt está fuera de rango." };
  }
  const style = payload.style ?? "photo";
  if (typeof style !== "string" || !BACKGROUND_STYLES.has(style)) {
    return { error: '"style" no es válido.' };
  }
  const aspectRatio = payload.aspectRatio ?? "4:5";
  if (typeof aspectRatio !== "string" || !(aspectRatio in BACKGROUND_DIMENSIONS)) {
    return { error: '"aspectRatio" no es válido.' };
  }
  return { prompt, style, aspectRatio };
}

async function handleBackground(request, response) {
  if (request.headers.authorization !== `Bearer ${TOKEN}`) {
    problemResponse(response, 401, "UNAUTHORIZED");
    return;
  }
  const contentType = (request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    problemResponse(response, 400, "INVALID_REQUEST");
    return;
  }
  let raw;
  try {
    raw = await readBody(request, 4096);
  } catch (error) {
    if (error && error.code === "TOO_LARGE") {
      problemResponse(response, 400, "INVALID_REQUEST");
      return;
    }
    problemResponse(response, 400, "INVALID_REQUEST");
    return;
  }
  const parsed = parseBackgroundRequest(raw);
  if ("error" in parsed) {
    problemResponse(response, 400, "INVALID_REQUEST");
    return;
  }

  if (backgroundMode === "error") {
    problemResponse(response, 502, "PROVIDER_ERROR");
    return;
  }
  if (backgroundMode === "timeout") {
    problemResponse(response, 504, "INFERENCE_TIMEOUT", 5);
    return;
  }
  if (backgroundMode === "slow") {
    await sleep(backgroundDelayMs);
  }
  if (backgroundMode === "invalid-output") {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("not a png");
    return;
  }

  const [width, height] = BACKGROUND_DIMENSIONS[parsed.aspectRatio];
  const requestId = request.headers["x-request-id"] ?? "";
  response.writeHead(200, {
    "Content-Type": "image/png",
    "X-Request-Id": String(requestId),
    "X-Cutly-AI-Origin": "generated",
    "X-Cutly-AI-Provider": "e2e-local",
    "X-Cutly-AI-Model": "e2e-background-v1",
    "X-Cutly-AI-Model-Version": "abcdef12",
    "X-Cutly-AI-Cost-Usd": "0.0000",
    "X-Cutly-AI-Moderated": "true",
    "X-Cutly-Generation-Ms": "5",
    "X-Cutly-Output-Width": String(width),
    "X-Cutly-Output-Height": String(height),
  });
  response.end(backgroundPng(parsed.aspectRatio));
}

async function handleControl(request, response) {
  if (request.method === "GET") {
    json(response, 200, { mode: backgroundMode, delayMs: backgroundDelayMs });
    return;
  }
  if (request.method !== "POST") {
    json(response, 405, { error: "method_not_allowed" });
    return;
  }
  const raw = await readBody(request, 1024);
  let payload;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    json(response, 400, { error: "invalid_json" });
    return;
  }
  if (payload && typeof payload === "object") {
    if (payload.mode !== undefined) {
      if (typeof payload.mode !== "string" || !CONTROL_MODES.has(payload.mode)) {
        json(response, 400, { error: "invalid_mode" });
        return;
      }
      backgroundMode = payload.mode;
    }
    if (payload.delayMs !== undefined) {
      if (typeof payload.delayMs !== "number" || payload.delayMs < 0 || payload.delayMs > 10_000) {
        json(response, 400, { error: "invalid_delay" });
        return;
      }
      backgroundDelayMs = payload.delayMs;
    }
  }
  json(response, 200, { mode: backgroundMode, delayMs: backgroundDelayMs });
}

const server = createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;

  if (path === "/__control") {
    void handleControl(request, response);
    return;
  }

  if (request.method === "GET" && path === "/health") {
    json(response, 200, { status: "ok" });
    return;
  }
  if (request.method === "GET" && path === "/ready") {
    json(response, 200, {
      status: "ok",
      model: "isnet-general-use",
      capacity: { slots: 1, inFlight: 0 },
    });
    return;
  }

  if (request.method === "POST" && path === "/v1/remove-background") {
    if (request.headers.authorization !== `Bearer ${TOKEN}`) {
      json(response, 401, problem(401, "UNAUTHORIZED"));
      return;
    }

    let bytes = 0;
    request.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > 6 * 1024 * 1024) {
        request.destroy();
      }
    });
    request.on("end", () => {
      response.writeHead(200, {
        "Content-Type": "image/png",
        "X-Cutly-Model": "isnet-general-use",
        "X-Cutly-Model-Version": "abcdef12",
        "X-Cutly-Inference-Ms": "12",
        "X-Cutly-Input-Width": String(CUTOUT_WIDTH),
        "X-Cutly-Input-Height": String(CUTOUT_HEIGHT),
        "X-Cutly-Output-Width": String(CUTOUT_WIDTH),
        "X-Cutly-Output-Height": String(CUTOUT_HEIGHT),
        "X-Cutly-Refined": "false",
      });
      response.end(CUTOUT);
    });
    return;
  }

  if (request.method === "POST" && path === "/v1/ai-backgrounds") {
    void handleBackground(request, response).catch(() => {
      if (!response.headersSent) {
        problemResponse(response, 500, "INTERNAL_ERROR");
      } else {
        response.end();
      }
    });
    return;
  }

  json(response, 404, { error: "not_found" });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`AI mock listening on http://127.0.0.1:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
