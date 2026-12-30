import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { canvasImage, expectLiveAssets, openDiagnostics, pickFile } from "./support/upload";

type Rgba = [number, number, number, number];

const RESULT = "Resultado simulado";

async function pixelAt(page: Page, x: number, y: number): Promise<Rgba | null> {
  return page.locator('canvas[role="img"]').evaluate(
    (element, point) => {
      const canvas = element as HTMLCanvasElement;
      const context = canvas.getContext("2d");
      if (!context) {
        return null;
      }
      const data = context.getImageData(point.x, point.y, 1, 1).data;
      return [data[0], data[1], data[2], data[3]] as [number, number, number, number];
    },
    { x, y },
  );
}

async function averageCornerPixel(page: Page): Promise<Rgba> {
  const points = [
    [2, 2],
    [40, 2],
    [2, 40],
    [40, 40],
  ] as const;
  const samples = await Promise.all(points.map(([x, y]) => pixelAt(page, x, y)));
  const sum = samples.reduce(
    (accumulator, sample) => {
      const [r, g, b, a] = sample ?? [0, 0, 0, 0];
      return {
        r: accumulator.r + r,
        g: accumulator.g + g,
        b: accumulator.b + b,
        a: accumulator.a + a,
      };
    },
    { r: 0, g: 0, b: 0, a: 0 },
  );
  const count = samples.length;
  return [
    Math.round(sum.r / count),
    Math.round(sum.g / count),
    Math.round(sum.b / count),
    Math.round(sum.a / count),
  ];
}

async function canvasDataUrl(page: Page): Promise<string> {
  return page
    .locator('canvas[role="img"]')
    .evaluate((element) => (element as HTMLCanvasElement).toDataURL("image/png"));
}

async function bootToEditing(page: Page, name = "retrato.png", size = { width: 240, height: 180 }) {
  await page.goto("/app");
  const png = await canvasImage(page, size);
  await pickFile(page, { name, mimeType: "image/png", buffer: png });
  await expect(page.getByRole("img", { name: `Vista previa de ${name}` })).toBeVisible();
  // En móvil el panel vive en un bottom sheet oculto hasta abrirse.
  const start = page.getByRole("button", { name: "Quitar fondo" });
  if (!(await start.isVisible())) {
    await page
      .getByRole("navigation", { name: "Acciones del editor" })
      .getByRole("button", { name: "Abrir editor" })
      .click();
  }
  await start.click();
  await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 12_000 });
  await page.getByRole("button", { name: "Editar fondo" }).click();
  await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
  await expect(page.locator('canvas[role="img"]')).toBeVisible();
}

async function uploadOwnBackground(
  page: Page,
  name = "propio.png",
  size = { width: 320, height: 180 },
) {
  const png = await canvasImage(page, size);
  await page.locator("#bg-input").setInputFiles({ name, mimeType: "image/png", buffer: png });
}

async function expectOwnBackgrounds(page: Page, count: number) {
  await expect(
    page.locator("li").filter({ hasText: "Fondos propios vivos" }).locator("code"),
  ).toHaveText(String(count));
}

test.describe("F10 · editor de fondos y composición en canvas", () => {
  test("aplica color, hex, degradado, biblioteca e imagen propia con undo/redo", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await bootToEditing(page);
    const canvas = page.locator('canvas[role="img"]');
    await expect(canvas).toHaveAttribute(
      "aria-label",
      /Composición de retrato\.png: fondo Sin fondo/,
    );
    await expect(page.getByText("Recorte simulado")).toBeVisible();

    // Color sólido + validación hex y atajos de historial.
    await page.getByRole("button", { name: "Lima" }).click();
    await expect(page.getByText(/Fondo aplicado/)).toBeVisible();
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);

    const hex = page.getByRole("textbox", { name: "Color personalizado", exact: true });
    await hex.fill("#12345");
    await expect(page.locator("#hex-input")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(/Usa un hex de 6 dígitos/)).toBeVisible();
    await hex.fill("#123456");
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([18, 52, 86, 255]);
    // Los atajos se ignoran mientras se escribe: salimos del campo antes de usarlos.
    await hex.blur();

    await page.keyboard.press("Control+z");
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);
    await page.keyboard.press("Control+Shift+z");
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([18, 52, 86, 255]);
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+y");
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([18, 52, 86, 255]);
    await expect(page.getByRole("button", { name: "Rehacer" })).toBeDisabled();

    // Degradado de dos stops con ángulo editable.
    await page.getByRole("tab", { name: "Degradado" }).click();
    await page.getByRole("button", { name: "Atardecer" }).click();
    await expect
      .poll(() => pixelAt(page, 4, 4))
      .toEqual(
        expect.arrayContaining([expect.any(Number), expect.any(Number), expect.any(Number), 255]),
      );
    const gradientTop = await pixelAt(page, 4, 4);
    const gradientBottom = await pixelAt(page, 796, 996);
    expect(gradientTop?.[0]).toBeGreaterThan(225);
    expect(gradientTop?.[2]).toBeGreaterThan(130);
    expect(gradientBottom?.[1]).toBeGreaterThan(215);
    expect(gradientBottom?.[2]).toBeLessThan(120);

    await page.getByRole("button", { name: "Añadir stop" }).click();
    await expect(page.getByLabel("Color del stop 3")).toBeVisible();
    await page.getByLabel("Ángulo del degradado").fill("0");
    await expect
      .poll(async () => {
        const top = await pixelAt(page, 400, 5);
        const bottom = await pixelAt(page, 400, 995);
        return Math.abs((top?.[1] ?? 0) - (bottom?.[1] ?? 0));
      })
      .toBeGreaterThan(20);

    // Biblioteca curada con miniatura, licencia y atribución visibles.
    const beforeLibrary = await canvasDataUrl(page);
    await page.getByRole("tab", { name: "Fondos" }).click();
    const library = page.getByRole("group", { name: "Fondos curados" });
    await library.getByRole("button", { name: /Papel/ }).click();
    await expect(page.getByText(/Licencia CC0-1\.0/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Papel/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(async () => (await canvasDataUrl(page)) === beforeLibrary).toBe(false);
    await expect
      .poll(async () => {
        const [r, g, b, a] = await averageCornerPixel(page);
        return a === 255 && r > 195 && g > 190 && b > 170 && r < 250;
      })
      .toBe(true);

    // Imagen propia: se valida en local, nunca se envía al servidor.
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") {
        requests.push(`${request.method()} ${request.url()}`);
      }
    });
    await page.getByRole("tab", { name: "Subir" }).click();
    await expect(page.getByText(/No se sube al servidor/)).toBeVisible();

    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    await page
      .locator("#bg-input")
      .setInputFiles({ name: "malo.svg", mimeType: "image/svg+xml", buffer: svg });
    await expect(page.locator('[role="alert"]').filter({ hasText: "Los SVG" })).toBeVisible();
    await expect(page.getByAltText(/Fondo propio/)).toHaveCount(0);

    await uploadOwnBackground(page, "propio.png");
    await expect(page.getByText(/Fondo aplicado: imagen propia/)).toBeVisible();
    await expect(page.getByAltText("Fondo propio propio.png")).toBeVisible();
    await expect(page.locator('canvas[role="img"]')).toHaveAttribute(
      "aria-label",
      /fondo Imagen propia: propio\.png/,
    );
    await expectOwnBackgrounds(page, 1);
    expect(requests).toEqual([]);

    // Encuadre contain: el fondo 16:9 deja ver el relleno neutro en las esquinas.
    await page
      .getByRole("group", { name: "Encaje de la imagen propia" })
      .getByRole("button", { name: "Encajar" })
      .click();
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([207, 216, 211, 255]);
    await page
      .getByRole("group", { name: "Encaje de la imagen propia" })
      .getByRole("button", { name: "Cubrir" })
      .click();
    await expect
      .poll(
        async () =>
          !(JSON.stringify(await pixelAt(page, 4, 4)) === JSON.stringify([207, 216, 211, 255])),
      )
      .toBe(true);

    // Atajos Alt+R y Ctrl/Cmd+E.
    const scale = page.getByRole("slider", { name: "Escala" });
    const scaleOutput = page.locator('output[for="scale-range"]');
    await scale.fill("150");
    await expect(scaleOutput).toHaveText("150 %");
    await scale.blur();
    await page.keyboard.press("Alt+r");
    await expect(scaleOutput).toHaveText("100 %");
    await page.keyboard.press("Control+e");
    await expect(page.getByRole("heading", { name: "Descargar imagen" })).toBeVisible();
  });

  test("comparación antes/después con tirador y Escape; foco y zoom", async ({ page }) => {
    test.setTimeout(60_000);
    await bootToEditing(page);
    await page.getByRole("button", { name: "Lima" }).click();

    const zoom = page.getByRole("slider", { name: "Zoom de la vista previa" });
    await zoom.fill("130");
    await expect(page.getByText("130%")).toBeVisible();
    await zoom.fill("100");

    await page.getByRole("button", { name: "Comparar antes / después" }).click();
    await expect(page.getByRole("heading", { name: "Antes / Después (simulado)" })).toBeVisible();
    const slider = page.getByRole("slider", { name: "Posición del tirador" });
    await slider.fill("35");
    await expect(slider).toHaveAttribute("aria-valuetext", "35 %");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);
  });

  test("el editor completo cumple WCAG A/AA (axe)", async ({ page }) => {
    test.setTimeout(60_000);
    await bootToEditing(page);
    await page.getByRole("tab", { name: "Degradado" }).click();
    await page.getByRole("button", { name: "Atardecer" }).click();
    await page.getByRole("tab", { name: "Fondos" }).click();
    await page
      .getByRole("group", { name: "Fondos curados" })
      .getByRole("button", { name: /Papel/ })
      .click();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();

    expect(
      results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.map((node) => node.target),
      })),
    ).toEqual([]);
  });
});

test.describe("F10 · móvil y bottom sheet", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("bottom sheet con foco atrapado, Escape, aspa, backdrop y acciones móviles", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await bootToEditing(page, "movil.png", { width: 200, height: 260 });

    // Al entrar en edición en móvil el bottom sheet se abre automáticamente.
    const nav = page.getByRole("navigation", { name: "Acciones del editor" });
    await expect(nav).toBeVisible();
    const dialog = page.getByRole("dialog", { name: "Editar fondo" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    const sheetBox = await dialog.boundingBox();
    expect(sheetBox?.height ?? 0).toBeLessThanOrEqual(844 * 0.86 + 2);

    const close = page.getByRole("button", { name: "Cerrar panel de edición" });
    const closeBox = await close.boundingBox();
    expect(closeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(closeBox?.width ?? 0).toBeGreaterThanOrEqual(44);

    // Foco atrapado: Shift+Tab desde el primer control vuelve al último.
    await close.focus();
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("#editor-sheet")).toHaveAttribute("inert", "");
    await expect(nav).toBeVisible();
    for (const name of ["Fondo", "Comparar", "Descargar"]) {
      const box = await nav.getByRole("button", { name }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    const fondo = nav.getByRole("button", { name: "Fondo" });
    await expect(fondo).toBeFocused();
    await fondo.click();
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("tab", { name: "Color" })).toBeFocused();
    await close.click();
    await expect(dialog).toBeHidden();
    await expect(fondo).toBeFocused();

    await fondo.click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(8, 8);
    await expect(dialog).toBeHidden();

    // Controles equivalentes a gestos: tabs, sliders y acciones de la barra.
    await fondo.click();
    await dialog.getByRole("tab", { name: "Fondos" }).tap();
    await dialog
      .getByRole("group", { name: "Fondos curados" })
      .getByRole("button", { name: /Papel/ })
      .tap();
    await expect.poll(() => pixelAt(page, 4, 4)).not.toBeNull();
    await dialog.getByRole("slider", { name: "Escala" }).fill("140");
    await dialog.getByRole("button", { name: "Centrar" }).tap();
    await expect(dialog.getByRole("button", { name: "Deshacer" })).toBeEnabled();
    await page.getByRole("button", { name: "Cerrar panel de edición" }).tap();
    await expect(dialog).toBeHidden();

    await nav.getByRole("button", { name: "Comparar" }).tap();
    await expect(page.getByRole("slider", { name: "Posición del tirador" })).toBeVisible();
    await nav.getByRole("button", { name: "Editor" }).tap();
    // Al volver a edición desde la barra móvil el sheet se reabre.
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
    await page.getByRole("button", { name: "Cerrar panel de edición" }).tap();
    await expect(dialog).toBeHidden();
    await nav.getByRole("button", { name: "Descargar" }).tap();
    // F12: la acción móvil abre el diálogo de exportación, no el bottom sheet.
    const exportDialog = page.getByRole("dialog", { name: "Descargar imagen" });
    await expect(exportDialog).toBeVisible();
    await expect(dialog).toBeHidden();
    await exportDialog.getByRole("button", { name: "Cancelar" }).tap();
    await expect(exportDialog).toBeHidden();
    await expect(dialog).toBeHidden();
    await expect(nav.getByRole("button", { name: "Descargar" })).toBeFocused();
  });
});

test.describe("F10 · rendimiento, regresión visual y soak", () => {
  test("100 cambios de fondo + 30 fondos propios sin fugas de memoria ni URLs", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await bootToEditing(page);
    await openDiagnostics(page);
    await expectLiveAssets(page, 1);
    await expectOwnBackgrounds(page, 0);

    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable").catch(() => undefined);
    await client.send("HeapProfiler.enable").catch(() => undefined);
    async function heapUsed(): Promise<number> {
      try {
        await client.send("HeapProfiler.collectGarbage");
      } catch {
        // Algunos Chromium no permiten forzar GC; seguimos con la métrica.
      }
      const { metrics } = await client.send("Performance.getMetrics");
      return metrics.find((metric) => metric.name === "JSHeapUsedSize")?.value ?? 0;
    }

    const baselineHeap = await heapUsed();

    // Muestreo de frames mientras se aplican 100 cambios de color reales.
    await page.evaluate(() => {
      const state = { deltas: [] as number[], last: 0, running: true };
      (window as unknown as { __frameState: typeof state }).__frameState = state;
      const tick = (time: number) => {
        if (!state.running) {
          return;
        }
        if (state.last > 0) {
          state.deltas.push(time - state.last);
        }
        state.last = time;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    const lima = page.getByRole("button", { name: "Lima" });
    const tinta = page.getByRole("button", { name: "Tinta" });
    for (let index = 0; index < 100; index += 1) {
      await (index % 2 === 0 ? lima : tinta).click();
    }
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([20, 27, 35, 255]);
    await page.waitForTimeout(300);
    const frameStats = await page.evaluate(() => {
      const state = (window as unknown as { __frameState: { deltas: number[]; running: boolean } })
        .__frameState;
      state.running = false;
      const sorted = [...state.deltas].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      return { count: sorted.length, median };
    });
    expect(frameStats.count).toBeGreaterThan(10);
    expect(frameStats.median).toBeLessThan(100);
    test.info().annotations.push({
      type: "perf",
      description: `mediana de frame ${frameStats.median.toFixed(1)} ms (~${(1000 / frameStats.median).toFixed(0)} FPS) sobre ${frameStats.count} frames`,
    });

    // Soak de fondos propios: se revocan al salir del historial acotado.
    await page.getByRole("tab", { name: "Subir" }).click();
    for (let cycle = 0; cycle < 30; cycle += 1) {
      await uploadOwnBackground(page, `ciclo-${cycle}.png`, { width: 96, height: 96 });
      await expectOwnBackgrounds(page, Math.min(cycle + 1, 21));
    }

    // La composición sigue siendo consistente y el heap no crece sin control.
    await expect(page.getByAltText("Fondo propio ciclo-29.png")).toBeVisible();
    const afterHeap = await heapUsed();
    if (baselineHeap > 0 && afterHeap > 0) {
      expect(afterHeap - baselineHeap).toBeLessThan(35 * 1024 * 1024);
      test.info().annotations.push({
        type: "memoria",
        description: `heap JS ${(baselineHeap / 1048576).toFixed(1)} → ${(afterHeap / 1048576).toFixed(1)} MB`,
      });
    }

    // Salir libera todos los fondos propios y deja el diagnóstico a cero.
    await page.getByRole("button", { name: "Nueva imagen" }).first().click();
    await expect(page.getByRole("dialog")).toContainText("¿Salir sin descargar?");
    await page.getByRole("button", { name: "Salir sin descargar" }).click();
    await expect(page.getByText("Lista para cargar")).toBeVisible();
    await expectOwnBackgrounds(page, 0);
    await expectLiveAssets(page, 0);
  });
});
