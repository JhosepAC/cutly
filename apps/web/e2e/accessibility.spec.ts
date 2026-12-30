import { expect, test, type Page } from "@playwright/test";
import {
  duplicateIds,
  expectActiveElementHasVisibleOutline,
  expectNoAxeViolations,
  expectNoHorizontalOverflow,
  findSmallTargets,
  pressUntilFocused,
} from "./support/accessibility";
import { canvasImage, pickFile } from "./support/upload";

const READY = "Tu imagen está lista";
const RESULT = "Resultado simulado";
const EDITING = "Editando el fondo (simulado)";
const COMPARING = "Antes / Después (simulado)";
const EXPORT_DIALOG = "Descargar imagen";

async function openDemo(page: Page): Promise<void> {
  const details = page.locator("details").filter({ hasText: "Herramientas de demo" });
  const isOpen = await details.evaluate((element) => (element as HTMLDetailsElement).open);
  if (!isOpen) {
    await details.locator("summary").click();
  }
}

async function uploadReady(page: Page, name = "accesible.png"): Promise<void> {
  const png = await canvasImage(page, { width: 240, height: 180 });
  await pickFile(page, { name, mimeType: "image/png", buffer: png });
  await expect(page.getByRole("heading", { name: READY })).toBeVisible();
}

test.describe("F16 · axe WCAG 2.2 AA en estados clave", () => {
  test("estructura semántica, ids únicos y enlace de salto en todas las páginas", async ({
    page,
  }) => {
    const paths = [
      "/",
      "/app",
      "/privacidad",
      "/terminos",
      "/accesibilidad",
      "/offline",
      "/esta-ruta-no-existe",
    ];
    for (const path of paths) {
      await page.goto(path);
      if (path === "/app") {
        await expect(page.getByText("Lista para cargar")).toBeVisible();
      }
      await expect(page.locator("html"), `lang en ${path}`).toHaveAttribute("lang", "es");
      await expect(page.locator("main#contenido"), `main en ${path}`).toHaveCount(1);
      await expect(page.locator("h1"), `h1 en ${path}`).toHaveCount(1);
      expect(await duplicateIds(page), `ids duplicados en ${path}`).toEqual([]);

      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();
      await expectActiveElementHasVisibleOutline(page);
      await page.keyboard.press("Enter");
      await expect(page.locator("main#contenido")).toBeFocused();
    }
  });

  test("procesando, error, límite temporal, sin conexión y cambios sin guardar", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/app");
    await openDemo(page);
    const png = await canvasImage(page, { width: 200, height: 150 });

    await pickFile(page, { name: "estados.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: READY })).toBeVisible();
    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await expect(page.getByRole("heading", { name: "Quitando el fondo (simulado)" })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Forzar error", exact: true }).click();
    await expect(page.getByRole("heading", { name: "El recorte no terminó" })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole("button", { name: "Cambiar imagen" }).click();
    await pickFile(page, { name: "limite.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: READY })).toBeVisible();
    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await page.getByRole("button", { name: "Forzar límite (20 s)" }).click();
    await expect(page.getByRole("heading", { name: "Espera un momento" })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole("button", { name: "Cambiar imagen" }).click();
    await pickFile(page, { name: "offline.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: READY })).toBeVisible();
    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await page.getByRole("button", { name: "Simular sin conexión" }).click();
    await expect(page.getByText(/Sigues dentro\. Sin conexión\./)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Reintentar conexión" }).click();
    await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Editar fondo" }).click();
    await expect(page.getByRole("heading", { name: EDITING })).toBeVisible();
    await page.getByRole("button", { name: "Lima" }).click();
    const panel = page.getByRole("complementary", { name: "Panel del editor" });
    await panel.getByRole("button", { name: "Nueva imagen" }).click();
    const dialog = page.getByRole("dialog", { name: "¿Salir sin descargar?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Seguir editando" })).toBeFocused();
    await expectNoAxeViolations(page);
  });

  test("resultado, diálogo de exportación y estado descargado", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/app");
    await uploadReady(page, "exportable.png");
    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 15_000 });
    await expectNoAxeViolations(page);

    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);

    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Descargar", exact: true }).click();
    const download = await downloadPromise;
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename()).toMatch(/^cutly-.*\.png$/);
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible({
      timeout: 15_000,
    });
    await expectNoAxeViolations(page);
  });
});

test.describe("F16 · teclado, foco y alternativa textual del canvas", () => {
  test("flujo completo solo con teclado: carga, recorte, edición, comparación y exportación", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/app");
    await expect(page.getByText("Lista para cargar")).toBeVisible();

    // Enlace de salto: primer Tab, visible y con foco; Enter lleva al main.
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Saltar al contenido" });
    await expect(skip).toBeFocused();
    const skipBox = await skip.boundingBox();
    expect(skipBox?.width ?? 0).toBeGreaterThan(80);
    await expectActiveElementHasVisibleOutline(page);
    await page.keyboard.press("Enter");
    await expect(page.locator("main#contenido")).toBeFocused();

    // Dropzone con Enter abre el selector nativo de archivos.
    const dropzone = page.getByRole("button", { name: /Arrastra una imagen aquí/ });
    await pressUntilFocused(page, dropzone, "Tab", 10);
    await expectActiveElementHasVisibleOutline(page);
    const png = await canvasImage(page, { width: 240, height: 180 });
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.keyboard.press("Enter"),
    ]);
    await chooser.setFiles({ name: "teclado.png", mimeType: "image/png", buffer: png });

    const live = page.locator("#live-region");
    await expect(page.getByRole("heading", { name: READY })).toBeFocused({ timeout: 10_000 });
    await expect(live).toHaveText("Imagen validada y lista. Preview disponible.");

    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Quitar fondo" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Quitando el fondo (simulado)" })).toBeFocused();
    await expect(page.getByRole("heading", { name: RESULT })).toBeFocused({ timeout: 15_000 });
    await expect(live).toHaveText("Resultado simulado. Puedes editar el fondo o descargar.");

    await pressUntilFocused(page, page.getByRole("button", { name: "Editar fondo" }), "Tab", 5);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: EDITING })).toBeFocused();
    await expect(live).toHaveText("Editando el fondo de la composición simulada.");

    // Pestañas del editor con flechas y selección con Enter.
    await pressUntilFocused(page, page.getByRole("tab", { name: "Color" }), "Tab", 5);
    await page.keyboard.press("ArrowRight");
    const gradientTab = page.getByRole("tab", { name: "Degradado" });
    await expect(gradientTab).toBeFocused();
    await expect(gradientTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("tab", { name: "Color" })).toBeFocused();
    await expect(page.getByRole("tab", { name: "Color" })).toHaveAttribute("aria-selected", "true");

    const lima = page.getByRole("button", { name: "Lima" });
    await pressUntilFocused(page, lima, "Tab", 20);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Fondo aplicado: color.")).toBeVisible();

    // El canvas tiene alternativa textual y los controles declaran sus atajos.
    const canvas = page.locator('canvas[role="img"]');
    await expect(canvas).toHaveAttribute("aria-label", /Composición de teclado\.png: fondo/);
    const description = await canvas.evaluate((element) => {
      const id = element.getAttribute("aria-describedby");
      return id ? (document.getElementById(id)?.textContent ?? "") : "";
    });
    expect(description).toContain("máscara simulada");
    expect(description).toContain("Encuadre:");
    expect(description).toContain("escala 100 %");
    expect(await canvas.textContent()).toContain("Vista previa de la composición en canvas");
    await expect(page.getByRole("button", { name: "Restablecer" })).toHaveAttribute(
      "aria-keyshortcuts",
      "Alt+R",
    );
    await expect(page.getByRole("button", { name: "Deshacer" })).toHaveAttribute(
      "aria-keyshortcuts",
      /Control\+Z/,
    );
    await expect(page.getByRole("button", { name: "Rehacer" })).toHaveAttribute(
      "aria-keyshortcuts",
      /Control\+Shift\+Z/,
    );

    // Comparación: grupos Antes/Después y tirador operable con flechas.
    await pressUntilFocused(
      page,
      page.getByRole("button", { name: "Comparar antes / después" }),
      "Tab",
      160,
    );
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: COMPARING })).toBeVisible();
    await expect(live).toHaveText("Comparando antes y después (simulado).");
    const slider = page.getByRole("slider", { name: "Posición del tirador" });
    await expect(slider).toBeFocused();
    const before = page.getByRole("group", { name: "Antes: imagen original teclado.png" });
    await expect(before).toBeVisible();
    await expect(before.getByRole("img", { name: "Imagen original: teclado.png" })).toBeVisible();
    const after = page.getByRole("group", {
      name: "Después: composición con recorte simulado",
    });
    await expect(after).toBeVisible();
    await expect(after.locator('canvas[role="img"]')).toBeVisible();

    await expect(slider).toHaveAttribute("aria-valuetext", "50 %");
    await expectActiveElementHasVisibleOutline(page);
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuetext", "51 %");
    await page.keyboard.press("PageUp");
    await expect(slider).toHaveAttribute("aria-valuetext", "61 %");
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuetext", "0 %");
    await page.keyboard.press("End");
    await expect(slider).toHaveAttribute("aria-valuetext", "100 %");
    await page.keyboard.press("ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuetext", "99 %");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: EDITING })).toBeFocused();
    await expect(live).toHaveText("Editando el fondo de la composición simulada.");

    // Diálogo de exportación: foco atrapado, Escape restaura y Ctrl+E reabre.
    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    for (let index = 0; index < 18; index += 1) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { name: EDITING })).toBeFocused();

    await page.keyboard.press("Control+e");
    await expect(dialog).toBeVisible();
    const downloadButton = dialog.getByRole("button", { name: "Descargar", exact: true });
    await pressUntilFocused(page, downloadButton, "Tab", 20);
    await expectActiveElementHasVisibleOutline(page);
    const downloadPromise = page.waitForEvent("download");
    await page.keyboard.press("Enter");
    const download = await downloadPromise;
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename()).toMatch(/^cutly-.*\.png$/);

    await expect(page.getByRole("heading", { name: "Descargado" })).toBeFocused({
      timeout: 15_000,
    });
    await expect(live).toHaveText("Descarga completada. El archivo está en tu dispositivo.");
  });
});

test.describe("F16 · reflow, zoom y tamaño de texto", () => {
  const pages = [
    "/",
    "/app",
    "/privacidad",
    "/terminos",
    "/accesibilidad",
    "/offline",
    "/esta-ruta-no-existe",
  ];

  for (const path of pages) {
    test(`sin desbordamiento horizontal de 320 a 2560 px en ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      if (path === "/app") {
        await expect(page.getByText("Lista para cargar")).toBeVisible();
      }
      await expect(page.locator("main#contenido")).toBeVisible();
      await expectNoHorizontalOverflow(page);

      // 640 px de ancho equivale a un escritorio de 1280 px al 200 % de zoom.
      await page.setViewportSize({ width: 640, height: 512 });
      await expectNoHorizontalOverflow(page);

      await page.setViewportSize({ width: 2560, height: 1440 });
      await expectNoHorizontalOverflow(page);
    });
  }

  test("texto al 200 % sin pérdida ni desbordamiento horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    for (const path of ["/", "/privacidad", "/terminos", "/accesibilidad", "/app"]) {
      await page.goto(path);
      if (path === "/app") {
        await expect(page.getByText("Lista para cargar")).toBeVisible();
      }
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      await expect(page.locator("main#contenido")).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
});

test.describe("F16 · móvil a 320 px y objetivos táctiles", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("el editor y todas sus pestañas caben a 320 px sin scroll horizontal", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/app");
    const png = await canvasImage(page, { width: 240, height: 180 });
    await pickFile(page, { name: "movil.png", mimeType: "image/png", buffer: png });

    const nav = page.getByRole("navigation", { name: "Acciones del editor" });
    await nav.getByRole("button", { name: "Abrir editor" }).click();
    const sheet = page.getByRole("dialog", { name: "Editar fondo" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: READY })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await sheet.getByRole("button", { name: "Quitar fondo" }).click();
    await expect(sheet.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 15_000 });
    await expectNoHorizontalOverflow(page);

    await sheet.getByRole("button", { name: "Editar fondo" }).click();
    await expect(sheet.getByRole("heading", { name: EDITING })).toBeVisible();

    for (const tab of ["Color", "Degradado", "Fondos", "Subir"]) {
      await sheet.getByRole("tab", { name: tab, exact: true }).click();
      await expect(sheet.getByRole("tab", { name: tab, exact: true })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expectNoHorizontalOverflow(page);
      const internal = await sheet.evaluate((element) => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      }));
      expect(internal.scrollWidth, `ancho interno de la hoja en ${tab}`).toBeLessThanOrEqual(
        internal.clientWidth + 1,
      );
    }
  });

  test("controles táctiles de al menos 44×44 px en portada, workspace y diálogos", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    expect(await findSmallTargets(page), "objetivos pequeños en portada").toEqual([]);

    await page.goto("/privacidad");
    expect(await findSmallTargets(page), "objetivos pequeños en privacidad").toEqual([]);

    await page.goto("/accesibilidad");
    expect(await findSmallTargets(page), "objetivos pequeños en accesibilidad").toEqual([]);

    await page.goto("/app");
    await expect(page.getByText("Lista para cargar")).toBeVisible();
    expect(await findSmallTargets(page), "objetivos pequeños en workspace vacío").toEqual([]);

    const png = await canvasImage(page, { width: 240, height: 180 });
    await pickFile(page, { name: "tactil.png", mimeType: "image/png", buffer: png });
    const nav = page.getByRole("navigation", { name: "Acciones del editor" });
    await nav.getByRole("button", { name: "Abrir editor" }).click();
    const sheet = page.getByRole("dialog", { name: "Editar fondo" });
    await expect(sheet.getByRole("heading", { name: READY })).toBeVisible();
    expect(await findSmallTargets(page), "objetivos pequeños en workspace listo").toEqual([]);

    await sheet.getByRole("button", { name: "Quitar fondo" }).click();
    await expect(sheet.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 15_000 });
    await sheet.getByRole("button", { name: "Editar fondo" }).click();
    await expect(sheet.getByRole("heading", { name: EDITING })).toBeVisible();
    expect(await findSmallTargets(page), "objetivos pequeños en editor").toEqual([]);

    for (const tab of ["Degradado", "Fondos", "Subir"]) {
      await sheet.getByRole("tab", { name: tab, exact: true }).click();
      expect(await findSmallTargets(page), `objetivos pequeños en pestaña ${tab}`).toEqual([]);
    }

    await sheet.getByRole("tab", { name: "Color", exact: true }).click();
    await sheet.getByRole("button", { name: "Comparar antes / después" }).click();
    await expect(sheet.getByRole("heading", { name: COMPARING })).toBeVisible();
    expect(await findSmallTargets(page), "objetivos pequeños en comparación").toEqual([]);
    await sheet.getByRole("button", { name: "Volver al editor" }).click();
    await expect(sheet.getByRole("heading", { name: EDITING })).toBeVisible();

    await sheet.getByRole("button", { name: "Descargar PNG" }).click();
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog).toBeVisible();
    expect(await findSmallTargets(page), "objetivos pequeños en diálogo de exportación").toEqual(
      [],
    );
  });
});

test.describe("F16 · preferencias del usuario y modo sin JavaScript", () => {
  test.describe("con prefers-reduced-motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("anula animaciones, transiciones y desplazamiento suave", async ({ page }) => {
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
          durationBase: root.getPropertyValue("--duration-base").trim(),
          durationSlow: root.getPropertyValue("--duration-slow").trim(),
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
      for (const token of [styles.durationFast, styles.durationBase, styles.durationSlow]) {
        expect(toMilliseconds(token).every((value) => value <= 0.02)).toBe(true);
      }
      expect(toMilliseconds(styles.animationDuration).every((value) => value <= 0.02)).toBe(true);
      expect(toMilliseconds(styles.transitionDuration).every((value) => value <= 0.02)).toBe(true);
      expect(styles.animationIterationCount).toBe("1");
    });
  });

  test.describe("sin JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("muestra un aviso claro y el contenido informativo sigue disponible", async ({ page }) => {
      for (const path of ["/", "/app", "/privacidad", "/accesibilidad"]) {
        await page.goto(path);
        const alert = page.getByRole("alert").filter({ hasText: "Cutly necesita JavaScript" });
        await expect(alert, `aviso sin JavaScript en ${path}`).toBeVisible();
        await expect(alert).toContainText("Activa JavaScript");
      }
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Quita el fondo");
      await page.goto("/privacidad");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Qué pasa con tu imagen");
      await page.goto("/accesibilidad");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accesibilidad de Cutly");
    });
  });
});
