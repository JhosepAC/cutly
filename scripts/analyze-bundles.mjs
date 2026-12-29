#!/usr/bin/env node
/**
 * Presupuestos de JavaScript por ruta (F14).
 *
 * Mide el JS inicial que referencia cada HTML prerenderizado (gzip nivel 9) y
 * el chunk diferido del editor, que puede localizarse por su marcador en
 * `apps/web/.next/static/chunks` aunque no aparezca en el HTML.
 *
 * Límites de ROADMAP F14:
 * - JS inicial por ruta: ≤ 200 KB gzip.
 * - Chunk del editor: ≤ 350 KB gzip.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(import.meta.dirname, "..");
const NEXT_DIR = path.join(ROOT, "apps", "web", ".next");
const SERVER_APP_DIR = path.join(NEXT_DIR, "server", "app");
const CHUNKS_DIR = path.join(NEXT_DIR, "static", "chunks");
const MAX_INITIAL_BYTES = 200 * 1024;
const MAX_EDITOR_CHUNK_BYTES = 350 * 1024;
/** Marcador exclusivo del editor cargado en diferido. */
const EDITOR_MARKER = "Herramientas de demo (nunca en producto)";

const ROUTE_FILES = [
  { name: "/", file: "index.html" },
  { name: "/app", file: "app.html" },
  { name: "/offline", file: "offline.html" },
  { name: "/privacidad", file: "privacidad.html" },
];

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

async function main() {
  let failed = false;
  const routes = [];

  for (const route of ROUTE_FILES) {
    const htmlPath = path.join(SERVER_APP_DIR, route.file);
    let html;
    try {
      html = await readFile(htmlPath, "utf8");
    } catch {
      console.error(`No se encontró el HTML prerenderizado de ${route.name}: ${htmlPath}`);
      failed = true;
      continue;
    }
    const scripts = [...extractScriptChunks(html)];
    let gzip = 0;
    let raw = 0;
    for (const script of scripts) {
      const stats = await gzipSize(path.join(NEXT_DIR, script));
      gzip += stats.gzip;
      raw += stats.raw;
    }
    const status = gzip <= MAX_INITIAL_BYTES ? "OK" : "EXCEDE";
    if (gzip > MAX_INITIAL_BYTES) {
      failed = true;
    }
    routes.push({ name: route.name, scripts: scripts.length, gzip, raw, status });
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

  console.log("Presupuestos de bundle (F14)");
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

void main();
