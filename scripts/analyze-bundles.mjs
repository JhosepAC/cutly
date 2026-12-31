#!/usr/bin/env node
/**
 * Presupuestos de JavaScript por ruta (F14/F15).
 *
 * Mide el JS inicial que referencia cada HTML servido en producción (gzip nivel
 * 9) y el chunk diferido del editor, que puede localizarse por su marcador en
 * `apps/web/.next/static/chunks` aunque no aparezca en el HTML.
 *
 * Desde F15 la CSP con nonce por petición hace que las páginas sean dinámicas:
 * ya no hay `.html` prerenderizados, así que el script arranca `next start` en
 * un puerto efímero, pide cada ruta y lo detiene al terminar.
 *
 * Límites de ROADMAP F14:
 * - JS inicial por ruta: ≤ 200 KB gzip.
 * - Chunk del editor: ≤ 350 KB gzip.
 */
import { spawn } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(import.meta.dirname, "..");
const APPS_WEB = path.join(ROOT, "apps", "web");
const NEXT_DIR = path.join(APPS_WEB, ".next");
const CHUNKS_DIR = path.join(NEXT_DIR, "static", "chunks");
const MAX_INITIAL_BYTES = 200 * 1024;
const MAX_EDITOR_CHUNK_BYTES = 350 * 1024;
/** Marcador exclusivo del editor cargado en diferido. */
const EDITOR_MARKER = "Herramientas de demo (nunca en producto)";

const ROUTES = ["/", "/app", "/offline", "/privacidad", "/terminos", "/accesibilidad"];

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function gzipSize(file) {
  const content = await readFile(file);
  const compressed = zlib.gzipSync(content, { level: 9 });
  return { raw: content.length, gzip: compressed.length, content };
}

function extractScriptChunks(html) {
  const chunks = new Set();
  const pattern = /src="(\/_next\/static\/chunks\/[^"]+\.js)"/g;
  for (const match of html.matchAll(pattern)) {
    chunks.add(match[1].replace(/^\/_next\//, ""));
  }
  return chunks;
}

async function walkJsFiles(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkJsFiles(full)));
    } else if (entry.name.endsWith(".js")) {
      files.push(full);
    }
  }
  return files;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") {
          resolve(address.port);
        } else {
          reject(new Error("No se pudo reservar un puerto efímero"));
        }
      });
    });
  });
}

async function waitForHealth(url, child, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  child.once("exit", () => {
    exited = true;
  });
  while (Date.now() < deadline) {
    if (exited) {
      throw new Error("El servidor Next.js terminó antes de estar listo");
    }
    try {
      const response = await fetch(`${url}/api/v1/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // El servidor aún está arrancando.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`El servidor Next.js no respondió en ${timeoutMs} ms`);
}

function stopServer(child) {
  if (child.exitCode !== null) {
    return;
  }
  child.kill();
  setTimeout(() => {
    if (child.exitCode === null) {
      child.kill("SIGKILL");
    }
  }, 3_000).unref();
}

async function withServer(url, callback) {
  const nextBin = path.join(APPS_WEB, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(
    process.execPath,
    [nextBin, "start", "--hostname", "127.0.0.1", "--port", url.port],
    {
      cwd: APPS_WEB,
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        SESSION_SECRET:
          process.env.SESSION_SECRET ?? "bundle-budget-session-secret-0123456789abcdef",
        CSRF_SECRET: process.env.CSRF_SECRET ?? "bundle-budget-csrf-secret-0123456789abcdef0123",
        IP_HASH_SALT: process.env.IP_HASH_SALT ?? "bundle-budget-ip-hash-salt-0123456789",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });
  try {
    await waitForHealth(url, child);
    return await callback();
  } catch (error) {
    if (stderr.trim()) {
      console.error(stderr.trim());
    }
    throw error;
  } finally {
    stopServer(child);
  }
}

async function main() {
  let failed = false;
  const routes = [];
  const port = await freePort();
  const baseUrl = new URL(`http://127.0.0.1:${port}`);

  const htmlByRoute = await withServer(baseUrl, async () => {
    const pages = new Map();
    for (const route of ROUTES) {
      const response = await fetch(new URL(route, baseUrl));
      if (!response.ok) {
        throw new Error(`La ruta ${route} respondió ${response.status}`);
      }
      pages.set(route, await response.text());
    }
    return pages;
  });

  for (const route of ROUTES) {
    const html = htmlByRoute.get(route) ?? "";
    const scripts = [...extractScriptChunks(html)];
    if (scripts.length === 0) {
      console.error(`No se encontraron chunks iniciales en el HTML de ${route}`);
      failed = true;
    }
    let gzip = 0;
    let raw = 0;
    for (const script of scripts) {
      let stats;
      try {
        stats = await gzipSize(path.join(NEXT_DIR, script));
      } catch {
        console.error(`No se encontró el chunk ${script} referenciado por ${route}`);
        failed = true;
        continue;
      }
      gzip += stats.gzip;
      raw += stats.raw;
    }
    const status = gzip <= MAX_INITIAL_BYTES ? "OK" : "EXCEDE";
    if (gzip > MAX_INITIAL_BYTES) {
      failed = true;
    }
    routes.push({ name: route, scripts: scripts.length, gzip, raw, status });
  }

  const editorChunks = [];
  try {
    for (const file of await walkJsFiles(CHUNKS_DIR)) {
      const content = await readFile(file);
      if (content.includes(EDITOR_MARKER)) {
        const stats = await gzipSize(file);
        editorChunks.push({
          file: path.relative(ROOT, file),
          gzip: stats.gzip,
          raw: stats.raw,
        });
      }
    }
  } catch (error) {
    console.error(`No se pudo inspeccionar ${CHUNKS_DIR}: ${String(error)}`);
    failed = true;
  }

  const editorGzip = editorChunks.reduce((total, chunk) => total + chunk.gzip, 0);
  if (editorChunks.length === 0) {
    console.error("No se encontró el chunk diferido del editor en .next/static/chunks.");
    failed = true;
  }
  if (editorGzip > MAX_EDITOR_CHUNK_BYTES) {
    failed = true;
  }

  console.log("Presupuestos de bundle (F14/F15)");
  console.log(`JS inicial máximo por ruta: ${formatKb(MAX_INITIAL_BYTES)} gzip`);
  for (const route of routes) {
    console.log(
      `  ${route.name.padEnd(12)} ${formatKb(route.gzip).padStart(10)} gzip (${formatKb(route.raw)} sin comprimir, ${route.scripts} chunks) [${route.status}]`,
    );
  }
  console.log(`Chunk del editor máximo: ${formatKb(MAX_EDITOR_CHUNK_BYTES)} gzip`);
  for (const chunk of editorChunks) {
    console.log(
      `  ${chunk.file} ${formatKb(chunk.gzip).padStart(10)} gzip (${formatKb(chunk.raw)} sin comprimir)`,
    );
  }
  console.log(
    `  Total editor ${formatKb(editorGzip)} gzip [${editorGzip <= MAX_EDITOR_CHUNK_BYTES ? "OK" : "EXCEDE"}]`,
  );

  if (failed) {
    console.error("Presupuesto de bundle incumplido.");
    process.exitCode = 1;
  }
}

void main().catch((error) => {
  console.error(String(error));
  process.exitCode = 1;
});
