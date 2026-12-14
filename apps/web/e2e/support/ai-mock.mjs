/**
 * Servicio de IA mock para los E2E del BFF (F07).
 *
 * F08 implementará la inferencia real; aquí solo se valida el contrato HTTP:
 * Bearer, multipart, cabeceras X-Cutly-* y un PNG RGBA válido de 64×64.
 */

import { createServer } from "node:http";
import { deflateSync } from "node:zlib";

const WIDTH = 64;
const HEIGHT = 64;
const PORT = Number(process.env.AI_MOCK_PORT ?? 4010);
const TOKEN = process.env.AI_SERVICE_TOKEN ?? "dev-token-change-me-1234";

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

function png() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = WIDTH * 4 + 1;
  const raw = Buffer.alloc(stride * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < WIDTH; x += 1) {
      const offset = row + 1 + x * 4;
      const inside = x > 16 && x < 48 && y > 16 && y < 48;
      raw[offset] = inside ? 11 : 198;
      raw[offset + 1] = inside ? 15 : 242;
      raw[offset + 2] = inside ? 20 : 78;
      raw[offset + 3] = 255;
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const CUTOUT = png();

function json(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

function problem(status, code) {
  return {
    type: `https://cutly.app/errors/${code.toLowerCase()}`,
    title: code,
    status,
    code,
  };
}

const server = createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;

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
        "X-Cutly-Input-Width": String(WIDTH),
        "X-Cutly-Input-Height": String(HEIGHT),
        "X-Cutly-Output-Width": String(WIDTH),
        "X-Cutly-Output-Height": String(HEIGHT),
        "X-Cutly-Refined": "false",
      });
      response.end(CUTOUT);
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
