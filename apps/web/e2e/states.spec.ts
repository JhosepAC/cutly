import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { canvasImage, pickFile } from "./support/upload";

type Rgba = [number, number, number, number];

interface LiveAudit {
  node: Element | null;
  messages: string[];
  observer?: MutationObserver;
}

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

function panelAlert(page: Page) {
  return page.getByRole("complementary", { name: "Panel del editor" }).getByRole("alert");
}

async function openDemo(page: Page): Promise<void> {
  const details = page.locator("details").filter({ hasText: "Herramientas de demo" });
  const isOpen = await details.evaluate((element) => (element as HTMLDetailsElement).open);
  if (!isOpen) {
    await details.locator("summary").click();
  }
}

async function bootToResult(page: Page, name = "estado.png"): Promise<Buffer> {
  await page.goto("/app");
  const png = await canvasImage(page, { width: 240, height: 180 });
  await pickFile(page, { name, mimeType: "image/png", buffer: png });
  await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar fondo" }).click();
  await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 12_000 });
  return png;
}

async function bootToEditing(page: Page, name = "estado.png"): Promise<void> {
  await bootToResult(page, name);
  await page.getByRole("button", { name: "Editar fondo" }).click();
  await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
  await page.getByRole("button", { name: "Lima" }).click();
  await expect.poll(() => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);
}

async function beforeUnloadPrevented(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

async function resolvedColor(
  page: Page,
  property: "background-color" | "color" | "border-top-color",
  value: string,
): Promise<string> {
  return page.evaluate(
    ({ property: cssProperty, value: cssValue }) => {
      const probe = document.createElement("div");
      probe.style.setProperty(cssProperty, cssValue);
      document.body.appendChild(probe);
      const computed = getComputedStyle(probe).getPropertyValue(cssProperty);
      probe.remove();
      return computed;
    },
    { property, value },
  );
}

async function exportedCorner(page: Page, buffer: Buffer): Promise<Rgba> {
  return page.evaluate(async (base64) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) {
      throw new Error("sin contexto 2D para inspeccionar la exportación");
    }
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(2, 2, 1, 1).data;
    bitmap.close();
    return [data[0], data[1], data[2], data[3]] as [number, number, number, number];
  }, buffer.toString("base64"));
}

test.describe("F13 · errores, estados y recuperación", () => {
  test("errores de procesamiento (timeout, 5xx, red, genérico) con reintento", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/app");
    await openDemo(page);
    const png = await canvasImage(page, { width: 200, height: 150 });
    const live = page.locator("#live-region");

    const cases = [
      {
        button: "Forzar timeout",
        code: "timeout",
        requestId: "req_demo_timeout",
        title: "El recorte tardó demasiado.",
        technical: "Tiempo de espera agotado.",
      },
      {
        button: "Forzar error 5xx",
        code: "server_error",
        requestId: "req_demo_server",
        title: "El servicio no está disponible.",
        technical: "Error del servidor.",
      },
      {
        button: "Forzar fallo de red",
        code: "network",
        requestId: "req_demo_network",
        title: "No pudimos conectar.",
        technical: "Fallo de red.",
      },
      {
        button: "Forzar error",
        code: "processing_failed",
        requestId: "req_demo_8f2c",
        title: "Hubo un problema temporal.",
        technical: "Error temporal del servicio.",
      },
    ] as const;

    for (const entry of cases) {
      await pickFile(page, { name: `error-${entry.code}.png`, mimeType: "image/png", buffer: png });
      await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
      await page.getByRole("button", { name: "Quitar fondo" }).click();
      await expect(
        page.getByRole("heading", { name: "Quitando el fondo (simulado)" }),
      ).toBeVisible();

      const trigger = page.getByRole("button", { name: entry.button, exact: true });
      await expect(trigger).toBeEnabled();
      await trigger.click();

      await expect(page.getByRole("heading", { name: "El recorte no terminó" })).toBeVisible();
      const alert = panelAlert(page);
      await expect(alert).toContainText(entry.title);
      await expect(alert).toContainText("Tu archivo sigue en memoria");
      await expect(alert).not.toContainText(/culpa|error tuyo|inválid/i);
      await expect(page.getByRole("button", { name: "Reintentar" })).toBeFocused();
      await expect(live).toHaveText(new RegExp(`El recorte no terminó\\. ${entry.title}`));
      await expect(live).not.toContainText("%");

      const technical = page.locator("details").filter({ hasText: "Detalles técnicos" });
      await technical.locator("summary").click();
      await expect(technical).toContainText(entry.technical);
      await expect(technical).toContainText(`Código: ${entry.code}`);
      await expect(technical).toContainText(`Referencia: ${entry.requestId}`);

      await page.getByRole("button", { name: "Reintentar" }).click();
      await expect(
        page.getByRole("heading", { name: "Quitando el fondo (simulado)" }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 12_000 });

      await page.getByRole("button", { name: "Reiniciar demo" }).click();
      await expect(page.getByRole("heading", { name: "Empieza con una imagen" })).toBeVisible();
    }
  });

  test("límite 429, archivo inválido y salidas de recuperación", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/app");
    await openDemo(page);
    const png = await canvasImage(page, { width: 200, height: 150 });
    const live = page.locator("#live-region");

    // Archivo inválido: mensaje accionable, sin registrar assets y eligiendo otro.
    await pickFile(page, {
      name: "notas.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 no es una imagen"),
    });
    await expect(page.getByRole("heading", { name: "Elige otra imagen" })).toBeVisible();
    await expect(panelAlert(page)).toContainText("Este archivo no es una imagen compatible.");
    await expect(panelAlert(page)).not.toContainText(/culpa|error tuyo/i);
    await expect(live).toHaveText("El archivo no es válido. Puedes elegir otro.");
    await expect(page.getByRole("button", { name: "Elegir otra" })).toBeFocused();

    await page.getByRole("button", { name: "Elegir otra" }).click();
    await expect(page.getByRole("heading", { name: "Empieza con una imagen" })).toBeVisible();
    await pickFile(page, { name: "valida.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();

    // 429: copy sin culpar, cuenta atrás bloqueada y salida a otra imagen.
    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await page.getByRole("button", { name: "Forzar límite (20 s)" }).click();
    await expect(page.getByRole("heading", { name: "Espera un momento" })).toBeVisible();
    await expect(page.getByText(/Se alcanzó el límite temporal de recortes\./)).toBeVisible();
    await expect(page.getByText(/Has hecho varios recortes/)).toHaveCount(0);
    await expect(live).toHaveText("Límite temporal activo. Espera antes de reintentar.");
    const countdown = page.getByRole("button", { name: /Reintentar en 00:(19|20)/ });
    await expect(countdown).toBeDisabled();
    await page.getByRole("button", { name: "Cambiar imagen" }).click();
    await expect(page.getByRole("heading", { name: "Empieza con una imagen" })).toBeVisible();
    await pickFile(page, { name: "tras-limite.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
    await page.getByRole("button", { name: "Empezar de nuevo" }).click();
    await expect(page.getByRole("heading", { name: "Empieza con una imagen" })).toBeVisible();
  });

  test("vista de transparencia con alpha real y exportación sin cambios", async ({ page }) => {
    test.setTimeout(90_000);
    await bootToEditing(page);

    const canvas = page.locator('canvas[role="img"]');
    await expect(canvas).toHaveAttribute(
      "aria-label",
      /Composición de estado\.png: fondo Color #C6F24E/,
    );
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);
    const opaqueCenter = await pixelAt(page, 400, 500);
    expect(opaqueCenter?.[3]).toBe(255);

    // La vista local muestra alpha real: esquinas transparentes y sujeto visible.
    await expect(page.getByRole("button", { name: "Ver transparencia" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.getByRole("button", { name: "Ver transparencia" }).click();
    await expect(page.getByRole("button", { name: "Ver fondo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas).toHaveAttribute(
      "aria-label",
      /Vista de transparencia de estado\.png: recorte sobre fondo transparente/,
    );
    const descriptionId = await canvas.getAttribute("aria-describedby");
    expect(descriptionId).toBeTruthy();
    await expect(page.locator(`#${descriptionId}`)).toContainText(
      "El fondo se oculta solo en esta vista; la composición no cambia.",
    );
    await expect.poll(async () => (await pixelAt(page, 4, 4))?.[3]).toBe(0);
    expect((await pixelAt(page, 400, 500))?.[3]).toBeGreaterThan(0);

    // Exportar con la vista activa usa la composición real (fondo Lima opaco).
    await page.getByRole("button", { name: "Descargar PNG" }).click();
    const dialog = page.getByRole("dialog", { name: "Descargar imagen" });
    await expect(dialog).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Descargar" }).click();
    const download = await downloadPromise;
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const exported = await readFile(filePath as string);
    expect(await exportedCorner(page, exported)).toEqual([198, 242, 78, 255]);
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible({
      timeout: 15_000,
    });
    // La vista local sigue activa tras exportar, pero el fondo real no cambió.
    await expect(page.getByRole("button", { name: "Ver fondo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "Ver fondo" }).click();
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);
  });

  test("auditoría aria-live, progreso por etapas, teclado y axe en comparación", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/app");
    const live = page.locator("#live-region");
    await expect(live).toHaveCount(1);
    await expect(live).toHaveAttribute("role", "status");
    await expect(live).toHaveAttribute("aria-live", "polite");
    await expect(live).toHaveAttribute("aria-atomic", "true");
    await expect(live).toHaveText("Listo. Elige, arrastra o pega una imagen para empezar.");

    await page.evaluate(() => {
      const node = document.getElementById("live-region");
      const audit: LiveAudit = { node, messages: [] };
      audit.observer = new MutationObserver(() => {
        const text = node?.textContent ?? "";
        if (audit.messages[audit.messages.length - 1] !== text) {
          audit.messages.push(text);
        }
      });
      if (node) {
        audit.observer.observe(node, { childList: true, characterData: true, subtree: true });
      }
      (window as unknown as { __cutlyLive?: LiveAudit }).__cutlyLive = audit;
    });

    const png = await canvasImage(page, { width: 240, height: 180 });
    await pickFile(page, { name: "auditoria.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
    await expect(live).toHaveText("Imagen validada y lista. Preview disponible.");

    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 12_000 });

    await expect
      .poll(() =>
        page.evaluate(() => {
          const audit = (window as unknown as { __cutlyLive?: LiveAudit }).__cutlyLive;
          return (
            audit?.messages.some((message) => message.startsWith("Resultado simulado.")) ?? false
          );
        }),
      )
      .toBe(true);
    const audit = await page.evaluate(() => {
      const state = (window as unknown as { __cutlyLive?: LiveAudit }).__cutlyLive;
      return {
        sameNode: state?.node === document.getElementById("live-region"),
        messages: state?.messages ?? [],
      };
    });
    expect(audit.sameNode).toBe(true);
    for (let step = 1; step <= 5; step += 1) {
      expect(audit.messages.some((message) => message.startsWith(`Etapa ${step} de 5:`))).toBe(
        true,
      );
    }
    expect(audit.messages.every((message) => !message.includes("%"))).toBe(true);

    // Comparación: foco inicial, lector y teclado completo.
    await page.getByRole("button", { name: "Editar fondo" }).click();
    await page.getByRole("button", { name: "Lima" }).click();
    await page.getByRole("button", { name: "Comparar antes / después" }).click();
    await expect(page.getByRole("heading", { name: "Antes / Después (simulado)" })).toBeVisible();
    await expect(live).toHaveText("Comparando antes y después (simulado).");

    const slider = page.getByRole("slider", { name: "Posición del tirador" });
    const output = page.locator('output[for="compare-range"]');
    await expect(slider).toBeFocused();
    await expect(slider).toHaveValue("50");
    await expect(slider).toHaveAttribute("aria-valuetext", "50 %");
    await expect(output).toHaveText("50 %");
    const helpId = await slider.getAttribute("aria-describedby");
    expect(helpId).toBeTruthy();
    await expect(page.locator(`#${helpId}`)).toHaveText(
      "Usa las flechas izquierda y derecha para mover el tirador; Inicio y Fin lo llevan a los extremos.",
    );

    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuetext", "51 %");
    await expect(output).toHaveText("51 %");
    await page.keyboard.press("PageUp");
    await expect(slider).toHaveValue("61");
    await expect(slider).toHaveAttribute("aria-valuetext", "61 %");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("ArrowLeft");
    await expect(slider).toHaveValue("50");
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuetext", "0 %");
    await page.keyboard.press("End");
    await expect(slider).toHaveValue("100");
    await expect(slider).toHaveAttribute("aria-valuetext", "100 %");
    await slider.fill("35");
    await expect(slider).toHaveAttribute("aria-valuetext", "35 %");
    await expect(output).toHaveText("35 %");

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

    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
    await expect(live).toHaveText("Editando el fondo de la composición simulada.");
    await expect.poll(async () => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __cutlyLive?: LiveAudit }).__cutlyLive?.node ===
          document.getElementById("live-region"),
      ),
    ).toBe(true);
  });

  test("advertencia de salida con cambios sin exportar (beforeunload y diálogo)", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await bootToResult(page);
    expect(await beforeUnloadPrevented(page)).toBe(false);

    await page.getByRole("button", { name: "Editar fondo" }).click();
    await page.getByRole("button", { name: "Lima" }).click();
    expect(await beforeUnloadPrevented(page)).toBe(true);

    // Salida interna: confirma antes de perder cambios y permite seguir editando.
    await page
      .getByRole("complementary", { name: "Panel del editor" })
      .getByRole("button", { name: "Nueva imagen" })
      .click();
    const dialog = page.getByRole("dialog").filter({ hasText: "¿Salir sin descargar?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Seguir editando" }).click();
    await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
    expect(await beforeUnloadPrevented(page)).toBe(true);

    // Offline conserva la advertencia porque los cambios siguen sin descargar.
    await openDemo(page);
    await page.getByRole("button", { name: "Simular sin conexión" }).click();
    await expect(page.getByText(/Sigues dentro\. Sin conexión\./)).toBeVisible();
    expect(await beforeUnloadPrevented(page)).toBe(true);
    await page.getByRole("button", { name: "Reintentar conexión" }).click();
    await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
    expect(await beforeUnloadPrevented(page)).toBe(true);

    // Exportar limpia la advertencia.
    await page.getByRole("button", { name: "Descargar PNG" }).click();
    const exportDialog = page.getByRole("dialog", { name: "Descargar imagen" });
    const downloadPromise = page.waitForEvent("download");
    await exportDialog.getByRole("button", { name: "Descargar" }).click();
    await downloadPromise;
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible({
      timeout: 15_000,
    });
    expect(await beforeUnloadPrevented(page)).toBe(false);

    // Salir limpio no pide confirmación.
    await page.getByRole("button", { name: "Crear otra imagen" }).click();
    await expect(page.getByRole("heading", { name: "Empieza con una imagen" })).toBeVisible();
  });

  test("sin conexión no bloqueante: etapas congeladas, editar, exportar y toast", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/app");
    await openDemo(page);
    const png = await canvasImage(page, { width: 200, height: 150 });
    await pickFile(page, { name: "offline.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
    await page.getByRole("button", { name: "Quitar fondo" }).click();

    // Las etapas se congelan mientras no hay conexión y se reanudan al volver.
    await page.getByRole("button", { name: "Simular sin conexión" }).click();
    const banner = page.getByText(/Sigues dentro\. Sin conexión\./);
    await expect(banner).toBeVisible();
    await expect(page.locator("#live-region")).toHaveText(
      "Sin conexión. Puedes seguir con lo que ya tienes.",
    );
    const currentStage = page.locator(
      'ol[aria-label="Etapas del recorte"] li[aria-current="step"]',
    );
    await expect(currentStage).toContainText("Comprobando imagen");
    await page.waitForTimeout(1_600);
    await expect(currentStage).toContainText("Comprobando imagen");
    await expect(page.locator("#live-region")).toHaveText(
      "Sin conexión. Puedes seguir con lo que ya tienes.",
    );

    await page.getByRole("button", { name: "Reintentar conexión" }).click();
    await expect(
      page.getByText("Conexión restablecida. El resultado sigue disponible."),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 12_000 });

    // Ya en edición, sin conexión: se edita, se exporta y se confirma al reconectar.
    await page.getByRole("button", { name: "Editar fondo" }).click();
    await page.getByRole("button", { name: "Lima" }).click();
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([198, 242, 78, 255]);
    await page.getByRole("button", { name: "Simular sin conexión" }).click();
    await expect(banner).toBeVisible();
    await page.getByRole("button", { name: "Tinta" }).click();
    await expect(page.getByText(/Fondo aplicado: color\./)).toBeVisible();
    await expect.poll(() => pixelAt(page, 4, 4)).toEqual([20, 27, 35, 255]);

    await page.getByRole("button", { name: "Descargar PNG" }).click();
    const dialog = page.getByRole("dialog", { name: "Descargar imagen" });
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Descargar" }).click();
    await downloadPromise;
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(banner).toBeVisible();
    await expect(page.locator("#live-region")).toHaveText(
      "Sin conexión. Puedes seguir con lo que ya tienes.",
    );

    await page.getByRole("button", { name: "Reintentar conexión" }).click();
    await expect(
      page.getByText("Conexión restablecida. El resultado sigue disponible."),
    ).toBeVisible();
    await expect(banner).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible();
    await expect(page.locator("#live-region")).toHaveText(
      "Descarga completada. El archivo está en tu dispositivo.",
    );
  });

  test("regresión visual determinista de estados", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const snapshot = async (name: string) => {
      await testInfo.attach(`estado-${name}`, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    };

    // Vacío: mensaje claro y sin alertas.
    await page.goto("/app");
    await openDemo(page);
    await expect(page.getByRole("heading", { name: "Empieza con una imagen" })).toBeVisible();
    await expect(page.getByText("Aún no hay imagen")).toBeVisible();
    await expect(
      page
        .locator("p.text-ink-secondary", {
          hasText: "Elige, arrastra o pega una imagen para ver la composición aquí.",
        })
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByText("Lista para cargar")).toBeVisible();
    await expect(page.locator('aside[aria-label="Panel del editor"] [role="alert"]')).toHaveCount(
      0,
    );
    await expect(page.locator('canvas[role="img"]')).toHaveCount(0);
    const idlePanel = await page
      .getByRole("complementary", { name: "Panel del editor" })
      .boundingBox();
    expect(idlePanel?.width ?? 0).toBeGreaterThan(240);
    expect(idlePanel?.height ?? 0).toBeGreaterThan(160);
    await snapshot("vacio");

    const png = await canvasImage(page, { width: 240, height: 180 });
    await pickFile(page, { name: "visual.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Vista previa de visual.png" })).toBeVisible();
    await snapshot("lista");

    // Progreso: cinco etapas, ninguna barra ni porcentaje inventado.
    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await expect(page.getByRole("heading", { name: "Quitando el fondo (simulado)" })).toBeVisible();
    const stages = page.locator('ol[aria-label="Etapas del recorte"] > li');
    await expect(stages).toHaveCount(5);
    const panel = page.getByRole("complementary", { name: "Panel del editor" });
    await expect(panel).not.toContainText("%");
    await expect(panel.getByRole("progressbar")).toHaveCount(0);
    const currentWeight = await stages
      .nth(0)
      .evaluate((element) => getComputedStyle(element).fontWeight);
    const nextWeight = await stages
      .nth(1)
      .evaluate((element) => getComputedStyle(element).fontWeight);
    expect(Number(currentWeight)).toBeGreaterThan(Number(nextWeight));
    await snapshot("procesando");

    // Error: alerta con token de peligro, foco en la acción y dentro del panel.
    await page.getByRole("button", { name: "Forzar error 5xx" }).click();
    await expect(page.getByRole("heading", { name: "El recorte no terminó" })).toBeVisible();
    const alert = panelAlert(page);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("El servicio no está disponible.");
    await expect(page.getByRole("button", { name: "Reintentar" })).toBeFocused();
    const alertStyle = await alert.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        backgroundColor: style.backgroundColor,
        borderTopColor: style.borderTopColor,
      };
    });
    expect(alertStyle.backgroundColor).toBe(
      await resolvedColor(page, "background-color", "var(--color-danger-bg)"),
    );
    expect(alertStyle.borderTopColor).toBe(
      await resolvedColor(page, "border-top-color", "var(--color-danger)"),
    );
    const alertBox = await alert.boundingBox();
    const errorPanel = await panel.boundingBox();
    expect(alertBox?.x ?? 0).toBeGreaterThanOrEqual(errorPanel?.x ?? 0);
    expect((alertBox?.x ?? 0) + (alertBox?.width ?? 0)).toBeLessThanOrEqual(
      (errorPanel?.x ?? 0) + (errorPanel?.width ?? 0) + 1,
    );
    await snapshot("error");

    // Límite temporal: aviso en token de warning y reintento bloqueado.
    await page.getByRole("button", { name: "Reintentar" }).click();
    await page.getByRole("button", { name: "Forzar límite (20 s)" }).click();
    await expect(page.getByRole("heading", { name: "Espera un momento" })).toBeVisible();
    const warning = page.getByText(/Podrás reintentar en \d{2}:\d{2}/);
    await expect(warning).toBeVisible();
    expect(await warning.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
      await resolvedColor(page, "background-color", "var(--color-warning-bg)"),
    );
    await expect(page.getByRole("button", { name: /Reintentar en 00:(19|20)/ })).toBeDisabled();
    await snapshot("limite");

    await page.getByRole("button", { name: "Cambiar imagen" }).click();
    await expect(page.getByRole("heading", { name: "Empieza con una imagen" })).toBeVisible();

    // Resultado: canvas 4:5 con composición simulada visible.
    await pickFile(page, { name: "visual.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Quitar fondo" }).click();
    await expect(page.getByRole("heading", { name: RESULT })).toBeVisible({ timeout: 12_000 });
    const resultCanvas = page.locator('canvas[role="img"]');
    await expect(resultCanvas).toBeVisible();
    await expect(resultCanvas).toHaveAttribute("aria-label", /Composición de visual\.png/);
    await expect(page.getByText("Recorte simulado")).toBeVisible();
    const canvasBox = await resultCanvas.boundingBox();
    expect(canvasBox?.width ?? 0).toBeGreaterThan(100);
    expect((canvasBox?.width ?? 0) / (canvasBox?.height ?? 1)).toBeCloseTo(0.8, 1);
    await snapshot("resultado");

    // Sin conexión: banner de warning por encima del editor y sin bloquear acciones.
    await page.getByRole("button", { name: "Editar fondo" }).click();
    await page.getByRole("button", { name: "Simular sin conexión" }).click();
    const offlineBanner = page.getByText(/Sigues dentro\. Sin conexión\./);
    await expect(offlineBanner).toBeVisible();
    expect(
      await offlineBanner.evaluate(
        (element) => getComputedStyle(element.parentElement ?? element).backgroundColor,
      ),
    ).toBe(await resolvedColor(page, "background-color", "var(--color-warning-bg)"));
    const bannerBox = await offlineBanner.boundingBox();
    expect(bannerBox?.x ?? 0).toBeGreaterThanOrEqual(0);
    expect((bannerBox?.x ?? 0) + (bannerBox?.width ?? 0)).toBeLessThanOrEqual(1280);
    await expect(page.getByRole("button", { name: "Reintentar conexión" })).toBeVisible();
    await snapshot("sin-conexion");
    await page.getByRole("button", { name: "Reintentar conexión" }).click();

    // Descargado: panel de confirmación con archivo y acciones disponibles.
    await page.getByRole("button", { name: "Lima" }).click();
    await page.getByRole("button", { name: "Descargar PNG" }).click();
    const dialog = page.getByRole("dialog", { name: "Descargar imagen" });
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Descargar" }).click();
    await downloadPromise;
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(panel.getByText(/cutly-\d{8}-\d{6}-[0-9a-f]+\.png/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Descargar otra vez" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Crear otra imagen" })).toBeVisible();
    await snapshot("descargado");
  });
});
