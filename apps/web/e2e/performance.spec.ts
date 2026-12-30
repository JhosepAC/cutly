import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { canvasImage, expectLiveAssets, openDiagnostics, pickFile } from "./support/upload";

// Las mediciones F14 comparten servidor y CPU: ejecutarlas en serie evita que
// el soak o el export 4096 contaminen la medición de Web Vitals.
test.describe.configure({ mode: "serial" });

const EDITOR_MARKER = "Herramientas de demo (nunca en producto)";
const EXPORT_DIALOG = "Descargar imagen";

function pngSize(buffer: Buffer): { width: number; height: number } {
  expect(buffer.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

async function bootToEditing(page: Page): Promise<void> {
  await page.goto("/app");
  const png = await canvasImage(page, { width: 240, height: 300 });
  await pickFile(page, { name: "rendimiento.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("img", { name: "Vista previa de rendimiento.png" })).toBeVisible();
  const start = page.getByRole("button", { name: "Quitar fondo" });
  if (!(await start.isVisible())) {
    await page
      .getByRole("navigation", { name: "Acciones del editor" })
      .getByRole("button", { name: "Abrir editor" })
      .click();
  }
  await start.click();
  await expect(page.getByRole("heading", { name: "Resultado simulado" })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Editar fondo" }).click();
  await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
  await expect(page.locator('canvas[role="img"]')).toBeVisible();
}

async function heapUsed(page: Page): Promise<number> {
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable").catch(() => undefined);
  await client.send("HeapProfiler.enable").catch(() => undefined);
  await client.send("HeapProfiler.collectGarbage").catch(() => undefined);
  const { metrics } = await client.send("Performance.getMetrics");
  await client.detach().catch(() => undefined);
  return metrics.find((metric) => metric.name === "JSHeapUsedSize")?.value ?? 0;
}

test.describe("F14 · presupuestos de bundle servidos", () => {
  test("el HTML servido no incluye el editor y el JS inicial cabe en 200 KB gzip", async ({
    request,
  }) => {
    for (const route of ["/", "/app"]) {
      const response = await request.get(route);
      expect(response.ok()).toBe(true);
      const html = await response.text();
      const sources = [
        ...new Set(
          [...html.matchAll(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/g)].map(
            (match) => match[1] ?? "",
          ),
        ),
      ];
      expect(sources.length).toBeGreaterThan(0);
      let gzipBytes = 0;
      for (const source of sources) {
        const script = await request.get(source);
        expect(script.ok()).toBe(true);
        const body = await script.body();
        expect(body.includes(EDITOR_MARKER)).toBe(false);
        gzipBytes += gzipSync(body, { level: 9 }).length;
      }
      test.info().annotations.push({
        type: "bundle",
        description: `${route}: ${(gzipBytes / 1024).toFixed(1)} KB gzip en ${sources.length} chunks iniciales`,
      });
      expect(gzipBytes).toBeLessThanOrEqual(200 * 1024);
    }
  });
});

test.describe("F14 · Web Vitals móviles", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  test("landing y editor cumplen LCP ≤ 2,5 s, CLS ≤ 0,1 e INP ≤ 200 ms", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    // El primer render tras `next build` paga la inicialización en frío del
    // servidor local; se calienta fuera de la medición para medir la página.
    await request.get("/");
    await request.get("/app");
    await page.addInitScript(() => {
      const state = {
        lcp: 0,
        cls: 0,
        events: [] as number[],
      };
      (window as unknown as { __vitals: typeof state }).__vitals = state;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            state.lcp = Math.max(state.lcp, entry.startTime);
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
      } catch {
        // Navegador sin LCP: el test fallará al comprobar lcp > 0.
      }
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & {
              hadRecentInput?: boolean;
              value?: number;
            };
            if (!shift.hadRecentInput) {
              state.cls += shift.value ?? 0;
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {
        // Sin layout-shift el CLS queda en 0.
      }
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const event = entry as PerformanceEntry & { interactionId?: number };
            if (event.interactionId) {
              state.events.push(event.duration);
            }
          }
        }).observe({
          type: "event",
          buffered: true,
          durationThreshold: 16,
        } as PerformanceObserverInit & {
          durationThreshold: number;
        });
      } catch {
        // Sin Event Timing el INP se mide como 0 (interacciones rápidas).
      }
    });

    const routes: { path: string; ready: () => Promise<void> }[] = [
      {
        path: "/",
        ready: async () => {
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        },
      },
      {
        path: "/app",
        ready: async () => {
          await page.locator('input[type="file"]').first().waitFor({ state: "attached" });
          await expect(page.getByText("Lista para cargar")).toBeVisible();
        },
      },
    ];

    for (const route of routes) {
      await page.goto(route.path, { waitUntil: "load" });
      await route.ready();
      await page.waitForTimeout(500);
      await page.getByRole("button", { name: /Cambiar tema/ }).click();
      await page.waitForTimeout(250);
      const vitals = await page.evaluate(() => {
        const state = (
          window as unknown as { __vitals: { lcp: number; cls: number; events: number[] } }
        ).__vitals;
        return {
          lcp: state.lcp,
          cls: state.cls,
          inp: state.events.length > 0 ? Math.max(...state.events) : 0,
          events: state.events.length,
        };
      });
      test.info().annotations.push({
        type: "web-vitals",
        description: `${route.path}: LCP ${vitals.lcp.toFixed(0)} ms, CLS ${vitals.cls.toFixed(4)}, INP ${vitals.inp.toFixed(1)} ms (${vitals.events} eventos)`,
      });
      expect(vitals.lcp).toBeGreaterThan(0);
      expect(vitals.lcp).toBeLessThanOrEqual(2500);
      expect(vitals.cls).toBeLessThanOrEqual(0.1);
      expect(vitals.inp).toBeLessThanOrEqual(200);
    }
  });
});

test.describe("F14 · exportación 4096 y refinado guiado", () => {
  test("exporta 4096 px con refinado en worker y tiempo acotado", async ({ page }) => {
    test.setTimeout(180_000);
    await bootToEditing(page);
    await page.evaluate(() => {
      const Original = window.Worker;
      const state = { count: 0, urls: [] as string[] };
      (window as unknown as { __refinementWorkers: typeof state }).__refinementWorkers = state;
      window.Worker = new Proxy(Original, {
        construct(target, args) {
          state.count += 1;
          state.urls.push(String(args[0]));
          return Reflect.construct(target, args);
        },
      });
    });

    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog).toBeVisible();
    await dialog.locator('label:has(input[name="export-size"][value="high"])').click();
    await expect(dialog.getByText("3276 × 4096 px")).toBeVisible();
    await expect(dialog.locator('input[name="export-size"][value="high"]')).toBeChecked();

    const started = Date.now();
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Descargar" }).click();
    const download = await downloadPromise;
    expect(await download.failure()).toBeNull();
    const path = await download.path();
    expect(path).toBeTruthy();
    const buffer = await readFile(path as string);
    const elapsed = Date.now() - started;

    expect(pngSize(buffer)).toEqual({ width: 3276, height: 4096 });
    expect(buffer.length).toBeGreaterThan(0);

    const workers = await page.evaluate(
      () =>
        (window as unknown as { __refinementWorkers: { count: number; urls: string[] } })
          .__refinementWorkers,
    );
    expect(workers.count).toBeGreaterThanOrEqual(1);

    // Muestra de píxeles para confirmar alpha y composición tras el refinado.
    const sample = await page.evaluate(async (base64) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        throw new Error("sin contexto 2D");
      }
      context.drawImage(bitmap, 0, 0);
      const pixel = (x: number, y: number) => {
        const data = context.getImageData(x, y, 1, 1).data;
        return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
      };
      const result = {
        width: bitmap.width,
        height: bitmap.height,
        corner: pixel(2, 2),
        center: pixel(Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2)),
      };
      bitmap.close();
      return result;
    }, buffer.toString("base64"));

    expect([sample.width, sample.height]).toEqual([3276, 4096]);
    expect(sample.corner[3]).toBe(0);
    expect(sample.center[3]).toBe(255);

    test.info().annotations.push({
      type: "perf",
      description: `export 4096 con refinado: ${elapsed} ms, ${(buffer.length / 1048576).toFixed(2)} MB PNG, ${workers.count} worker(s)`,
    });
    // Presupuesto F14 ≤2 s en hardware objetivo local; en CI se deja margen
    // para la variabilidad de runners compartidos.
    expect(elapsed).toBeLessThanOrEqual(process.env.CI ? 5000 : 2000);
    await expect(dialog).toBeHidden();
  });
});

test.describe("F14 · soak de 100 ciclos", () => {
  test("100 ciclos de carga, recorte y reinicio sin fugas de assets ni heap", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto("/app");
    await openDiagnostics(page);
    const png = await canvasImage(page, { width: 96, height: 96 });
    const baselineHeap = await heapUsed(page);
    const panel = page.getByRole("complementary", { name: "Panel del editor" });
    const confirm = page.getByRole("dialog").filter({ hasText: "¿Salir sin descargar?" });

    for (let cycle = 0; cycle < 100; cycle += 1) {
      await pickFile(page, {
        name: `soak-${cycle}.png`,
        mimeType: "image/png",
        buffer: png,
      });
      await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
      await expectLiveAssets(page, 1);

      if (cycle % 10 === 0) {
        // Un ciclo completo de cada diez recorre procesamiento, composición y salida.
        await page.getByRole("button", { name: "Quitar fondo" }).click();
        await expect(page.getByRole("heading", { name: "Resultado simulado" })).toBeVisible({
          timeout: 20_000,
        });
        await page.getByRole("button", { name: "Editar fondo" }).click();
        await expect(
          page.getByRole("heading", { name: "Editando el fondo (simulado)" }),
        ).toBeVisible();
        await expect(page.locator('canvas[role="img"]')).toBeVisible();
        await page.getByRole("button", { name: "Nueva imagen", exact: true }).first().click();
        if (await confirm.isVisible().catch(() => false)) {
          await confirm.getByRole("button", { name: "Salir sin descargar" }).click();
        }
      } else {
        await panel.getByRole("button", { name: "Empezar de nuevo" }).click();
      }

      await expect(page.getByText("Lista para cargar")).toBeVisible();
      await expectLiveAssets(page, 0);
    }

    await expectLiveAssets(page, 0);
    const afterHeap = await heapUsed(page);
    if (baselineHeap > 0 && afterHeap > 0) {
      const delta = afterHeap - baselineHeap;
      test.info().annotations.push({
        type: "memoria",
        description: `heap JS ${(baselineHeap / 1048576).toFixed(1)} → ${(afterHeap / 1048576).toFixed(1)} MB tras 100 ciclos`,
      });
      expect(delta).toBeLessThan(40 * 1024 * 1024);
    }
  });
});
