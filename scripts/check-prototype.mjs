#!/usr/bin/env node
/**
 * Comprueba el prototipo navegable F04 en Chromium.
 *
 * Uso: pnpm design:check:prototype
 * Requisitos: Node 24+ y Chromium de Playwright (instalado en apps/web).
 *
 * Cobertura:
 * - Todos los estados del selector, sin errores de consola.
 * - Sin desbordamiento horizontal a 320, 768 y 1440 px.
 * - Un único bloque de panel visible por estado.
 * - Estructura accesible básica (IDs, etiquetas, nombres, aria-*).
 * - Flujo procesar -> resultado -> editor -> comparar -> salir.
 * - Diálogos de exportación, cambios sin descargar y privacidad.
 * - Bottom sheet móvil con foco atrapado y cierre con Escape.
 * - Tabs con navegación por flechas, Inicio y Fin.
 * - Movimiento reducido.
 *
 * Sin dependencias nuevas: resuelve @playwright/test desde apps/web.
 */

import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireFromWeb = createRequire(path.join(root, "apps/web", "package.json"));
const playwrightEntry = requireFromWeb.resolve("@playwright/test");
const playwrightModule = await import(pathToFileURL(playwrightEntry).href);
const chromium = playwrightModule.default?.chromium ?? playwrightModule.chromium;
if (!chromium) {
  console.error("No se pudo cargar Chromium desde @playwright/test.");
  process.exit(1);
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const STATES = [
  "landing",
  "invalid",
  "validating",
  "ready",
  "processing",
  "processing-long",
  "result",
  "editor",
  "compare",
  "exporting",
  "exported",
  "error",
  "rate-limit",
  "offline",
  "ai",
  "unsaved",
  "privacy",
];

const VIEWPORTS = [
  { name: "320×640", width: 320, height: 640 },
  { name: "768×1024", width: 768, height: 1024 },
  { name: "1440×900", width: 1440, height: 900 },
];

const failures = [];
let checks = 0;

function record(ok, label, detail = "") {
  checks += 1;
  const status = ok ? "OK  " : "FALLA";
  const suffix = detail ? ` — ${detail}` : "";
  console.log(`${status}  ${label}${suffix}`);
  if (!ok) failures.push(`${label}${suffix}`);
}

function section(title) {
  console.log(`\n## ${title}`);
}

async function startServer() {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/favicon.ico") {
        response.writeHead(204).end();
        return;
      }
      let relative = decodeURIComponent(url.pathname);
      if (relative === "/" || relative === "") relative = "/design/prototype/index.html";
      const file = path.resolve(root, `.${relative}`);
      if (file !== root && !file.startsWith(root + path.sep)) {
        response.writeHead(403).end("Forbidden");
        return;
      }
      const info = await stat(file);
      if (!info.isFile()) {
        response.writeHead(404).end("Not found");
        return;
      }
      response.writeHead(200, {
        "content-type": MIME_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      createReadStream(file).pipe(response);
    } catch {
      response.writeHead(404).end("Not found");
    }
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return { server, baseURL: `http://127.0.0.1:${address.port}` };
}

const { server, baseURL } = await startServer();
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  colorScheme: "light",
});

const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];

page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));

async function gotoPrototype() {
  await page.goto(`${baseURL}/design/prototype/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.cutlyPrototype));
}

async function showState(name, options = { focus: false }) {
  await page.evaluate(({ state, opts }) => window.cutlyPrototype.showState(state, opts), {
    state: name,
    opts: options,
  });
  await page.waitForTimeout(120);
}

async function overflowReport() {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const width = doc.clientWidth;
    const offenders = [];
    for (const element of document.querySelectorAll("body *")) {
      if (element.closest(".svg-sprite")) continue;
      const style = getComputedStyle(element);
      if (style.position === "fixed" && style.visibility === "hidden") continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.right > width + 1 || rect.left < -1) {
        offenders.push(
          `${element.tagName.toLowerCase()}${element.className ? `.${String(element.className).split(" ").join(".")}` : ""} [${Math.round(rect.left)}, ${Math.round(rect.right)}]`,
        );
        if (offenders.length >= 6) break;
      }
    }
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: width,
      offenders,
    };
  });
}

async function visiblePanelBlocks() {
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll(".panel-block")).filter(
        (element) => !element.hidden && element.getClientRects().length > 0,
      ).length,
  );
}

async function basicAudit() {
  return page.evaluate(() => {
    const problems = [];
    const counts = new Map();
    for (const element of document.querySelectorAll("[id]")) {
      counts.set(element.id, (counts.get(element.id) ?? 0) + 1);
    }
    for (const [id, count] of counts) {
      if (count > 1) problems.push(`ID duplicado: ${id}`);
    }

    const textOf = (element) =>
      (element.getAttribute("aria-label") ?? element.textContent ?? "").trim();

    for (const element of document.querySelectorAll("[aria-labelledby]")) {
      for (const id of element.getAttribute("aria-labelledby").split(/\s+/)) {
        if (id && !document.getElementById(id)) problems.push(`aria-labelledby roto: ${id}`);
      }
    }
    for (const element of document.querySelectorAll("[aria-describedby]")) {
      for (const id of element.getAttribute("aria-describedby").split(/\s+/)) {
        if (id && !document.getElementById(id)) problems.push(`aria-describedby roto: ${id}`);
      }
    }
    for (const element of document.querySelectorAll("[aria-controls]")) {
      for (const id of element.getAttribute("aria-controls").split(/\s+/)) {
        if (id && !document.getElementById(id)) problems.push(`aria-controls roto: ${id}`);
      }
    }

    for (const element of document.querySelectorAll("button")) {
      if (!textOf(element)) problems.push(`Botón sin nombre: ${element.outerHTML.slice(0, 80)}`);
      if (!element.hasAttribute("type")) problems.push("Botón sin type explícito");
    }

    for (const element of document.querySelectorAll("a")) {
      if (!element.getAttribute("href")) problems.push("Enlace sin href");
      if (!textOf(element) && !element.getAttribute("aria-label"))
        problems.push("Enlace sin nombre");
    }

    for (const element of document.querySelectorAll("input, select, textarea")) {
      if (element instanceof HTMLInputElement && element.type === "hidden") continue;
      const id = element.id;
      const explicit = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
      const wrapped = element.closest("label");
      const labelledBy = element.getAttribute("aria-labelledby");
      const candidates = [
        element.getAttribute("aria-label"),
        labelledBy
          ? labelledBy
              .split(/\s+/)
              .map((value) => document.getElementById(value)?.textContent ?? "")
              .join(" ")
          : null,
        explicit?.textContent,
        wrapped?.textContent,
      ];
      const name = candidates.find((value) => value && value.trim())?.trim() ?? "";
      if (!name) {
        problems.push(`Control sin etiqueta: ${element.tagName.toLowerCase()}#${id || "(sin id)"}`);
      }
    }

    for (const element of document.querySelectorAll("img")) {
      if (!element.hasAttribute("alt")) problems.push("Imagen sin atributo alt");
    }
    for (const element of document.querySelectorAll('[role="img"]')) {
      if (!textOf(element)) problems.push("role=img sin nombre accesible");
    }
    if (!document.documentElement.lang) problems.push("html sin lang");
    if (!document.querySelector(".skip-link"))
      problems.push("Falta enlace para saltar al contenido");
    if (!document.querySelector("#live-region[aria-live]")) problems.push("Falta región viva");

    return problems;
  });
}

function collectRuntimeErrors(label) {
  const combined = [...consoleErrors, ...pageErrors];
  record(
    combined.length === 0,
    `Sin errores de consola (${label})`,
    combined.slice(0, 3).join(" | "),
  );
  consoleErrors.length = 0;
  pageErrors.length = 0;
}

/* ==========================================================================
   Carga y estructura
   ========================================================================== */

section("Carga");
await gotoPrototype();
record((await page.title()).includes("Cutly"), "La página carga con título de Cutly");
record(await page.locator("#screen-landing").isVisible(), "La landing es visible al cargar");
record(await page.locator("#screen-workspace").isHidden(), "El workspace está oculto al cargar");

section("Estructura accesible");
const auditProblems = await basicAudit();
record(
  auditProblems.length === 0,
  "Auditoría estructural básica",
  auditProblems.slice(0, 6).join(" | "),
);
collectRuntimeErrors("carga");

/* ==========================================================================
   Todos los estados × viewports
   ========================================================================== */

for (const viewport of VIEWPORTS) {
  section(`Estados a ${viewport.name}`);
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await gotoPrototype();

  for (const stateName of STATES) {
    await showState(stateName);
    const overflow = await overflowReport();
    const isLanding = ["landing", "invalid", "privacy"].includes(stateName);
    const blocks = await visiblePanelBlocks();

    record(
      overflow.scrollWidth <= overflow.clientWidth + 1,
      `${stateName}: sin desbordamiento horizontal`,
      overflow.scrollWidth > overflow.clientWidth + 1
        ? `${overflow.scrollWidth}px > ${overflow.clientWidth}px · ${overflow.offenders.join(" · ")}`
        : "",
    );

    if (isLanding) {
      record(
        blocks === 0,
        `${stateName}: el panel de edición no está visible`,
        `${blocks} bloques`,
      );
    } else {
      record(blocks === 1, `${stateName}: un único bloque de panel visible`, `${blocks} bloques`);
    }
  }

  collectRuntimeErrors(`estados ${viewport.name}`);
}

/* ==========================================================================
   Reflow con texto al 200 %
   ========================================================================== */

section("Texto al 200 % (reflow)");
await page.setViewportSize({ width: 640, height: 900 });
await gotoPrototype();
await page.evaluate(() => {
  document.documentElement.style.fontSize = "200%";
});
for (const stateName of ["landing", "ready", "result", "editor", "compare", "exported"]) {
  await showState(stateName);
  const overflow = await overflowReport();
  record(
    overflow.scrollWidth <= overflow.clientWidth + 1,
    `${stateName}: sin desbordamiento con texto al 200 %`,
    overflow.scrollWidth > overflow.clientWidth + 1
      ? `${overflow.scrollWidth}px > ${overflow.clientWidth}px · ${overflow.offenders.join(" · ")}`
      : "",
  );
}
await page.evaluate(() => {
  document.documentElement.style.fontSize = "";
});
collectRuntimeErrors("texto 200 %");

/* ==========================================================================
   Flujo principal
   ========================================================================== */

section("Flujo principal");
await page.setViewportSize({ width: 1440, height: 900 });
await gotoPrototype();
await showState("ready");
record(
  await page.locator("#app-export").evaluate((element) => element.hidden),
  "Descargar está oculto antes de recortar",
);
await page.evaluate(() => document.querySelector("#app-export")?.click());
record(
  !(await page.locator("#export-dialog").evaluate((element) => element.open)),
  "El diálogo de exportación no se abre antes de recortar",
);
record(
  (await page.locator("#toast-region").textContent()).includes("Primero quita el fondo"),
  "Se explica por qué no se puede descargar todavía",
);
await page.getByRole("button", { name: "Quitar fondo", exact: true }).first().click();
await page.waitForFunction(
  () => document.querySelector("#workspace")?.dataset.state === "result",
  undefined,
  { timeout: 9000 },
);
record(
  (await page.locator("#workspace").getAttribute("data-state")) === "result",
  "Procesar lleva al resultado",
);

await page.getByRole("button", { name: "Editar fondo", exact: true }).first().click();
record(
  (await page.locator("#workspace").getAttribute("data-state")) === "editor",
  "Editar fondo abre el editor",
);
record(await page.locator('[data-show="editor"]').isVisible(), "El panel del editor está visible");

await page.getByRole("button", { name: "Comparar", exact: true }).first().click();
record(
  (await page.locator("#workspace").getAttribute("data-state")) === "compare",
  "Comparar abre el estado de comparación",
);
record(
  await page.locator("#compare-overlay").isVisible(),
  "El overlay de comparación está visible",
);

const clipBefore = await page
  .locator("#compare-overlay")
  .evaluate((element) => element.style.clipPath);
await page.locator("#compare-range").evaluate((element) => {
  element.value = "75";
  element.dispatchEvent(new Event("input", { bubbles: true }));
});
const clipAfter = await page
  .locator("#compare-overlay")
  .evaluate((element) => element.style.clipPath);
record(
  clipBefore !== clipAfter && clipAfter.includes("25%"),
  "El tirador de comparación actualiza el recorte",
  `${clipBefore} -> ${clipAfter}`,
);

await page.getByRole("button", { name: "Volver al editor", exact: true }).click();
record(
  (await page.locator("#workspace").getAttribute("data-state")) === "editor",
  "Salir de comparación vuelve al editor",
);
collectRuntimeErrors("flujo principal");

/* ==========================================================================
   Diálogos
   ========================================================================== */

section("Diálogos");
await showState("editor");
await page
  .getByRole("button", { name: /^Descargar/ })
  .first()
  .click();
record(
  await page.locator("#export-dialog").evaluate((element) => element.open),
  "Exportar abre el diálogo",
);
const focusInExport = await page.evaluate(
  () => document.querySelector("#export-dialog")?.contains(document.activeElement) ?? false,
);
record(focusInExport, "El foco entra en el diálogo de exportación");
await page.keyboard.press("Escape");
record(
  !(await page.locator("#export-dialog").evaluate((element) => element.open)),
  "Escape cierra el diálogo de exportación",
);

await showState("unsaved");
record(
  await page.locator("#unsaved-dialog").evaluate((element) => element.open),
  "Abrir salida con cambios abre el diálogo",
);
await page.getByRole("button", { name: "Seguir editando", exact: true }).click();
record(
  !(await page.locator("#unsaved-dialog").evaluate((element) => element.open)),
  "Seguir editando cierra el diálogo sin salir",
);
record(
  (await page.locator("#workspace").getAttribute("data-state")) === "editor",
  "Seguir editando mantiene el editor",
);

await showState("landing");
await page.getByRole("link", { name: "Leer el aviso de privacidad" }).click();
record(
  await page.locator("#privacy-dialog").evaluate((element) => element.open),
  "El aviso de privacidad abre el diálogo",
);
await page.getByRole("button", { name: "Entendido", exact: true }).click();
record(
  !(await page.locator("#privacy-dialog").evaluate((element) => element.open)),
  "Entendido cierra el aviso de privacidad",
);
collectRuntimeErrors("diálogos");

/* ==========================================================================
   Tabs
   ========================================================================== */

section("Tabs del editor");
await showState("editor");
await page.locator("#tab-color").focus();
await page.keyboard.press("ArrowRight");
record(
  (await page.locator("#tab-gradient").getAttribute("aria-selected")) === "true",
  "Flecha derecha mueve a Degradado",
);
record(await page.locator("#panel-gradient").isVisible(), "El panel de degradado es visible");
await page.keyboard.press("End");
record((await page.locator("#tab-ai").getAttribute("aria-selected")) === "true", "Fin mueve a IA");
await page.keyboard.press("Home");
record(
  (await page.locator("#tab-color").getAttribute("aria-selected")) === "true",
  "Inicio vuelve a Color",
);
collectRuntimeErrors("tabs");

/* ==========================================================================
   Bottom sheet móvil
   ========================================================================== */

section("Bottom sheet móvil");
await page.setViewportSize({ width: 390, height: 844 });
await gotoPrototype();
await page.evaluate(() => window.localStorage.clear());
await showState("editor");
record(
  await page
    .locator("#controls-panel")
    .evaluate((element) => element.classList.contains("is-open")),
  "El editor móvil abre el bottom sheet",
);
const focusInSheet = await page.evaluate(
  () => document.querySelector("#controls-panel")?.contains(document.activeElement) ?? false,
);
record(focusInSheet, "El foco entra en el bottom sheet");
await page.keyboard.press("Escape");
record(
  !(await page
    .locator("#controls-panel")
    .evaluate((element) => element.classList.contains("is-open"))),
  "Escape cierra el bottom sheet",
);
record(
  await page.locator("#controls-panel").evaluate((element) => element.hasAttribute("inert")),
  "El panel cerrado queda fuera del orden de foco",
);
await page.locator("#mobile-controls").click();
record(
  await page
    .locator("#controls-panel")
    .evaluate((element) => element.classList.contains("is-open")),
  "La barra móvil vuelve a abrir el panel",
);
await page.locator("#sheet-backdrop").click({ position: { x: 10, y: 10 } });
record(
  !(await page
    .locator("#controls-panel")
    .evaluate((element) => element.classList.contains("is-open"))),
  "Tocar el fondo cierra el bottom sheet",
);
collectRuntimeErrors("bottom sheet");

/* ==========================================================================
   Tema, flags y movimiento reducido
   ========================================================================== */

section("Tema y preferencias");
await page.setViewportSize({ width: 1440, height: 900 });
await gotoPrototype();
await showState("editor");
const themeBefore = await page.locator("html").getAttribute("data-theme");
await page.locator("#app-header .theme-toggle").click();
const themeAfter = await page.locator("html").getAttribute("data-theme");
record(
  themeBefore !== themeAfter,
  "El botón de tema cambia el tema",
  `${themeBefore} -> ${themeAfter}`,
);
record(
  (await page.locator('html[data-theme="dark"]').count()) === 1 ||
    (await page.locator('html[data-theme="light"]').count()) === 1,
  "El tema aplicado es explícito",
);

await showState("editor");
await page.locator("#ai-flag").click();
record(await page.locator("#tab-ai").isHidden(), "Desactivar el flag oculta la pestaña IA");
await showState("ai");
record(await page.locator("#tab-ai").isVisible(), "El estado IA reactiva el flag");

await page.emulateMedia({ reducedMotion: "reduce" });
await showState("processing");
const duration = await page
  .locator("#stage-overlay .overlay-block:not([hidden]) .spinner")
  .first()
  .evaluate((element) => {
    const value = getComputedStyle(element).animationDuration;
    return Number.parseFloat(value) * (value.includes("ms") ? 1 : 1000);
  });
record(duration <= 0.01, "Movimiento reducido desactiva las animaciones", `${duration} ms`);
await page.emulateMedia({ reducedMotion: "no-preference" });
collectRuntimeErrors("tema y preferencias");

/* ==========================================================================
   Limpieza
   ========================================================================== */

await context.close();
await browser.close();
await new Promise((resolve) => server.close(resolve));

section("Resumen");
if (failures.length === 0) {
  console.log(`Prototipo OK: ${checks} comprobaciones, 0 fallos.`);
  process.exit(0);
}

console.error(`Prototipo con ${failures.length} fallo(s):`);
for (const failure of failures) console.error(`- ${failure}`);
process.exit(1);
