import { expect, test } from "@playwright/test";
import {
  ensureEditorPanelOpen,
  expectActiveElementHasVisibleOutline,
  expectNoAxeViolations,
  expectNoHorizontalOverflow,
  findSmallTargets,
  pressUntilFocused,
} from "./support/accessibility";
import { canvasImage, pickFile } from "./support/upload";

test("compat: portada, workspace, privacidad y accesibilidad sin violaciones axe WCAG 2.2 AA @compat", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Quita el fondo");
  await expectNoAxeViolations(page);

  await page.goto("/privacidad");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Qué pasa con tu imagen");
  await expectNoAxeViolations(page);

  await page.goto("/accesibilidad");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accesibilidad de Cutly");
  await expectNoAxeViolations(page);

  await page.goto("/app");
  await expect(page.locator("#live-region")).toHaveCount(1);
  await expectNoAxeViolations(page);
});

test("compat: carga, recorte, edición, comparación y exportación @compat", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app");
  await expect(page.locator("#live-region")).toHaveCount(1);

  const png = await canvasImage(page, { width: 240, height: 180 });
  await pickFile(page, { name: "compat.png", mimeType: "image/png", buffer: png });
  await ensureEditorPanelOpen(page);
  const panel = page.getByRole("complementary", { name: "Panel del editor" });
  await expect(panel.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible({
    timeout: 15_000,
  });

  await panel.getByRole("button", { name: "Quitar fondo" }).click();
  await expect(panel.getByRole("heading", { name: "Resultado simulado" })).toBeVisible({
    timeout: 20_000,
  });

  await panel.getByRole("button", { name: "Editar fondo" }).click();
  await expect(panel.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
  await panel.getByRole("button", { name: "Lima" }).click();
  await expect(page.getByText("Fondo aplicado: color.")).toBeVisible();

  const canvas = page.locator('canvas[role="img"]');
  await expect(canvas).toHaveAttribute("aria-label", /Composición de compat\.png: fondo/);
  const description = await canvas.evaluate((element) => {
    const id = element.getAttribute("aria-describedby");
    return id ? (document.getElementById(id)?.textContent ?? "") : "";
  });
  expect(description).toContain("máscara simulada");
  expect(description).toContain("Encuadre:");

  await panel.getByRole("button", { name: "Comparar antes / después" }).click();
  await expect(panel.getByRole("heading", { name: "Antes / Después (simulado)" })).toBeVisible();
  const slider = page.getByRole("slider", { name: "Posición del tirador" });
  await slider.fill("35");
  await expect(slider).toHaveAttribute("aria-valuetext", "35 %");
  await panel.getByRole("button", { name: "Volver al editor" }).click();
  await expect(panel.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();

  await panel.getByRole("button", { name: "Descargar PNG" }).click();
  const dialog = page.getByRole("dialog", { name: "Descargar imagen" });
  await expect(dialog).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Descargar", exact: true }).click();
  const download = await downloadPromise;
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toMatch(/^cutly-.*\.png$/);
  await expect(panel.getByRole("heading", { name: "Descargado" })).toBeVisible({
    timeout: 20_000,
  });
});

test("compat: teclado y foco visible en escritorio @compat", async ({
  page,
  isMobile,
  browserName,
}) => {
  test.skip(isMobile, "El flujo de teclado se valida en navegadores de escritorio");
  await page.goto("/app");
  await expect(page.locator("#live-region")).toHaveCount(1);

  const skip = page.getByRole("link", { name: "Saltar al contenido" });
  if (browserName === "webkit") {
    // Safari (WebKit) omite enlaces al pulsar Tab salvo con accesibilidad de
    // teclado completa activada; verificamos foco, estilo visible y activación.
    await skip.focus();
  } else {
    await page.keyboard.press("Tab");
  }
  await expect(skip).toBeFocused();
  await expectActiveElementHasVisibleOutline(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("main#contenido")).toBeFocused();

  const dropzone = page.getByRole("button", { name: /Arrastra una imagen aquí/ });
  await pressUntilFocused(page, dropzone, "Tab", 10);
  await expectActiveElementHasVisibleOutline(page);
});

test("compat: reflujo sin desbordamiento horizontal entre 320 y 2560 px @compat", async ({
  page,
}) => {
  for (const width of [320, 640, 2560]) {
    const height = width === 2560 ? 1440 : 640;
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Quita el fondo");
    await expectNoHorizontalOverflow(page);

    await page.goto("/accesibilidad");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accesibilidad de Cutly");
    await expectNoHorizontalOverflow(page);

    await page.goto("/app");
    await expect(page.locator("#live-region")).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
  }
});

test.describe("compat: preferencias y modo sin JavaScript", () => {
  test.describe("con prefers-reduced-motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("compat: reduce animaciones, transiciones y scroll suave @compat", async ({ page }) => {
      await page.goto("/");
      const styles = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const probe = document.createElement("div");
        probe.style.animation = "cutly-probe 1s linear infinite";
        probe.style.transition = "opacity 1s linear";
        document.body.appendChild(probe);
        const computed = getComputedStyle(probe);
        const result = {
          scrollBehavior: root.scrollBehavior,
          durationFast: root.getPropertyValue("--duration-fast").trim(),
          animationDuration: computed.animationDuration,
          animationIterationCount: computed.animationIterationCount,
          transitionDuration: computed.transitionDuration,
        };
        probe.remove();
        return result;
      });

      expect(styles.scrollBehavior).toBe("auto");
      const toMilliseconds = (value: string) =>
        value
          .split(",")
          .map((part) => part.trim())
          .map((part) =>
            part.endsWith("ms") ? Number.parseFloat(part) : Number.parseFloat(part) * 1000,
          );
      expect(toMilliseconds(styles.durationFast).every((value) => value <= 0.02)).toBe(true);
      expect(toMilliseconds(styles.animationDuration).every((value) => value <= 0.02)).toBe(true);
      expect(toMilliseconds(styles.transitionDuration).every((value) => value <= 0.02)).toBe(true);
      expect(styles.animationIterationCount).toBe("1");
    });
  });

  test.describe("sin JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("compat: muestra el aviso de JavaScript necesario @compat", async ({ page }) => {
      await page.goto("/");
      const homeAlert = page.getByRole("alert").filter({ hasText: "Cutly necesita JavaScript" });
      await expect(homeAlert).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Quita el fondo");

      await page.goto("/app");
      await expect(
        page.getByRole("alert").filter({ hasText: "Cutly necesita JavaScript" }),
      ).toBeVisible();
    });
  });

  test("compat: objetivos táctiles de 44 px en móvil @compat", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Solo aplica a proyectos móviles con táctil");
    test.setTimeout(90_000);

    await page.goto("/");
    expect(await findSmallTargets(page), "objetivos pequeños en portada").toEqual([]);

    await page.goto("/accesibilidad");
    expect(await findSmallTargets(page), "objetivos pequeños en accesibilidad").toEqual([]);

    await page.goto("/app");
    await expect(page.locator("#live-region")).toHaveCount(1);
    expect(await findSmallTargets(page), "objetivos pequeños en workspace vacío").toEqual([]);

    const png = await canvasImage(page, { width: 240, height: 180 });
    await pickFile(page, { name: "tactil.png", mimeType: "image/png", buffer: png });
    await ensureEditorPanelOpen(page);
    const sheet = page.getByRole("dialog", { name: "Editar fondo" });
    await expect(sheet.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
    expect(await findSmallTargets(page), "objetivos pequeños en workspace listo").toEqual([]);
  });
});
