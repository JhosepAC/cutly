import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { canvasImage, pickFile } from "./support/upload";

type Rgba = [number, number, number, number];

interface ImageInspection {
  readonly width: number;
  readonly height: number;
  readonly corner: Rgba;
  readonly cornerFar: Rgba;
  readonly upperSubject: Rgba;
  readonly center: Rgba;
}

const EXPORT_DIALOG = "Descargar imagen";
const SAFE_FILENAME = /^cutly-\d{8}-\d{6}-[0-9a-f]{1,8}\.(png|jpg|webp)$/;

/** Tarjeta visible que envuelve al radio real (`sr-only`). */
function formatOption(dialog: Locator, format: "png" | "jpg" | "webp"): Locator {
  return dialog.locator(`label:has(input[name="export-format"][value="${format}"])`);
}

function sizeOption(dialog: Locator, size: "original" | "2048" | "high"): Locator {
  return dialog.locator(`label:has(input[name="export-size"][value="${size}"])`);
}

function expectColorClose(
  actual: Rgba,
  expected: readonly [number, number, number],
  tolerance: number,
) {
  expect(Math.abs(actual[0] - expected[0])).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(actual[1] - expected[1])).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(actual[2] - expected[2])).toBeLessThanOrEqual(tolerance);
  expect(actual[3]).toBe(255);
}

function pngInfo(buffer: Buffer) {
  expect(buffer.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  const chunks: string[] = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    chunks.push(buffer.subarray(offset + 4, offset + 8).toString("ascii"));
    offset += 12 + length;
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer.readUInt8(24),
    colorType: buffer.readUInt8(25),
    chunks,
  };
}

function webpChunks(buffer: Buffer): string[] {
  expect(buffer.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(buffer.subarray(8, 12).toString("ascii")).toBe("WEBP");
  const chunks: string[] = [];
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.subarray(offset, offset + 4).toString("ascii");
    const size = buffer.readUInt32LE(offset + 4);
    chunks.push(fourcc);
    offset += 8 + size + (size % 2);
  }
  return chunks;
}

/** Cabeceras de segmentos JPEG hasta el inicio del escaneo (SOS). */
function jpegSegments(buffer: Buffer): string[] {
  expect(buffer.subarray(0, 2).toString("hex")).toBe("ffd8");
  const markers: string[] = [];
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer.readUInt8(offset) !== 0xff) {
      break;
    }
    const marker = buffer.readUInt8(offset + 1);
    if (marker === 0xda || marker === 0xd9) {
      markers.push(`0x${marker.toString(16).padStart(2, "0")}`);
      break;
    }
    const length = buffer.readUInt16BE(offset + 2);
    const payload = buffer.subarray(offset + 4, offset + 2 + length);
    markers.push(
      `0x${marker.toString(16).padStart(2, "0")}:${payload.subarray(0, 8).toString("latin1")}`,
    );
    offset += 2 + length;
  }
  return markers;
}

function expectNoExifOrXmp(buffer: Buffer): void {
  const latin = buffer.toString("latin1");
  expect(latin).not.toContain("Exif");
  expect(latin).not.toContain("http://ns.adobe.com/xap/1.0/");
  expect(latin).not.toContain("xmpmeta");
}

async function inspectImage(page: Page, buffer: Buffer): Promise<ImageInspection> {
  return page.evaluate(async (base64) => {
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
      throw new Error("sin contexto 2D para inspeccionar la descarga");
    }
    context.drawImage(bitmap, 0, 0);
    const at = (x: number, y: number): [number, number, number, number] => {
      const data = context.getImageData(
        Math.max(0, Math.min(bitmap.width - 1, Math.floor(x))),
        Math.max(0, Math.min(bitmap.height - 1, Math.floor(y))),
        1,
        1,
      ).data;
      return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
    };
    const relative = (x: number, y: number) => at(bitmap.width * x, bitmap.height * y);
    const result: ImageInspection = {
      width: bitmap.width,
      height: bitmap.height,
      corner: at(2, 2),
      cornerFar: at(bitmap.width - 3, bitmap.height - 3),
      // Dentro de la zona opaca de la máscara radial (r ≤ 0,78).
      upperSubject: relative(0.5, 0.35),
      center: relative(0.5, 0.5),
    };
    bitmap.close();
    return result;
  }, buffer.toString("base64"));
}

async function captureDownload(
  page: Page,
  trigger: () => Promise<void>,
): Promise<{ suggested: string; buffer: Buffer }> {
  const downloadPromise = page.waitForEvent("download");
  await trigger();
  const download = await downloadPromise;
  expect(await download.failure()).toBeNull();
  const suggested = download.suggestedFilename();
  const path = await download.path();
  expect(path).toBeTruthy();
  const buffer = await readFile(path as string);
  expect(buffer.length).toBeGreaterThan(0);
  return { suggested, buffer };
}

async function bootToEditing(
  page: Page,
  options: { readonly width?: number; readonly height?: number; readonly name?: string } = {},
): Promise<void> {
  const width = options.width ?? 240;
  const height = options.height ?? 300;
  const name = options.name ?? "retrato.png";
  await page.goto("/app");
  const png = await canvasImage(page, { width, height });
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
  await expect(page.getByRole("heading", { name: "Resultado simulado" })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Editar fondo" }).click();
  await expect(page.getByRole("heading", { name: "Editando el fondo (simulado)" })).toBeVisible();
  await expect(page.locator('canvas[role="img"]')).toBeVisible();
}

test.describe("F12 · exportación y descarga", () => {
  test("PNG 2048 conserva alpha y color, sin metadatos y con nombre seguro", async ({ page }) => {
    test.setTimeout(120_000);
    await bootToEditing(page);

    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Se eliminan los metadatos del original/)).toBeVisible();
    await formatOption(dialog, "png").click();
    await sizeOption(dialog, "2048").click();
    await expect(dialog.locator('input[name="export-format"][value="png"]')).toBeChecked();
    await expect(dialog.locator('input[name="export-size"][value="2048"]')).toBeChecked();
    await expect(dialog.getByText("1638 × 2048 px")).toBeVisible();
    await expect(dialog.getByText("Sí (transparencia)")).toBeVisible();
    await expect(dialog.getByText("Peso estimado")).toBeVisible();
    await expect(dialog.getByText("Recomendado")).toBeVisible();
    // PNG es sin pérdida: no muestra control de calidad.
    await expect(dialog.getByLabel("Calidad")).toHaveCount(0);

    const { suggested, buffer } = await captureDownload(page, async () => {
      await dialog.getByRole("button", { name: "Descargar" }).click();
    });

    expect(suggested).toMatch(SAFE_FILENAME);
    expect(suggested.endsWith(".png")).toBe(true);
    expect(suggested).not.toContain("retrato");

    const png = pngInfo(buffer);
    expect(png).toMatchObject({ width: 1638, height: 2048, bitDepth: 8, colorType: 6 });
    expect(png.chunks[0]).toBe("IHDR");
    expect(png.chunks).toContain("IDAT");
    expect(png.chunks[png.chunks.length - 1]).toBe("IEND");
    for (const forbidden of ["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]) {
      expect(png.chunks).not.toContain(forbidden);
    }
    expectNoExifOrXmp(buffer);

    const image = await inspectImage(page, buffer);
    expect([image.width, image.height]).toEqual([1638, 2048]);
    expect(image.corner[3]).toBe(0);
    expect(image.cornerFar[3]).toBe(0);
    expect(image.upperSubject[3]).toBe(255);
    expectColorClose(image.center, [11, 15, 20], 2);

    const panel = page.getByRole("complementary", { name: "Panel del editor" });
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible();
    await expect(panel.getByText(suggested, { exact: true })).toBeVisible();
    await expect(panel.getByText(/1638 × 2048 px/)).toBeVisible();
    await expect(panel.getByText(/PNG/)).toBeVisible();
    await expect(
      page.locator('[role="status"]').filter({ hasText: `Descargado ${suggested}.` }),
    ).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  test("JPG se aplana sobre fondo o blanco, sin alpha ni EXIF/XMP", async ({ page }) => {
    test.setTimeout(120_000);
    await bootToEditing(page);
    await page.getByRole("button", { name: "Lima" }).click();
    await expect(page.getByText(/Fondo aplicado/).first()).toBeVisible();

    await page.keyboard.press("Control+e");
    let dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await formatOption(dialog, "jpg").click();
    await sizeOption(dialog, "2048").click();
    await expect(dialog.locator('input[name="export-format"][value="jpg"]')).toBeChecked();
    await expect(dialog.locator('input[name="export-size"][value="2048"]')).toBeChecked();
    await expect(dialog.getByText("No (fondo aplanado)")).toBeVisible();
    const quality = dialog.getByLabel("Calidad");
    await expect(quality).toHaveValue("90");
    await quality.fill("75");
    await expect(quality).toHaveValue("75");
    await expect(dialog.locator('output[for="export-quality"]')).toHaveText("75%");

    const first = await captureDownload(page, async () => {
      await dialog.getByRole("button", { name: "Descargar" }).click();
    });
    expect(first.suggested).toMatch(SAFE_FILENAME);
    expect(first.suggested.endsWith(".jpg")).toBe(true);
    expect(first.buffer.subarray(0, 3).toString("hex")).toBe("ffd8ff");
    expect(first.buffer.subarray(first.buffer.length - 2).toString("hex")).toBe("ffd9");
    const markers = jpegSegments(first.buffer);
    expect(markers.some((marker) => marker.startsWith("0xe1:Exif"))).toBe(false);
    expect(markers.some((marker) => marker.includes("xmp"))).toBe(false);
    expect(markers.some((marker) => marker.startsWith("0xfe:"))).toBe(false);
    expectNoExifOrXmp(first.buffer);

    const lima = await inspectImage(page, first.buffer);
    expect([lima.width, lima.height]).toEqual([1638, 2048]);
    expectColorClose(lima.corner, [198, 242, 78], 4);
    expectColorClose(lima.cornerFar, [198, 242, 78], 4);
    expectColorClose(lima.center, [11, 15, 20], 8);

    const panel = page.getByRole("complementary", { name: "Panel del editor" });
    await expect(panel.getByRole("heading", { name: "Descargado" })).toBeVisible();
    await expect(panel.getByText(first.suggested, { exact: true })).toBeVisible();
    await expect(panel.getByText(/1638 × 2048 px/)).toBeVisible();
    await expect(dialog).toBeHidden();

    // Volver a editar, quitar el fondo y exportar: el JPG se aplana sobre blanco.
    await panel.getByRole("button", { name: "Seguir editando" }).click();
    await page.getByRole("button", { name: "Sin fondo" }).click();
    await page.keyboard.press("Control+e");
    dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog.locator('input[name="export-format"][value="jpg"]')).toBeChecked();
    await expect(dialog.locator('input[name="export-size"][value="2048"]')).toBeChecked();
    await expect(dialog.getByLabel("Calidad")).toHaveValue("75");

    const second = await captureDownload(page, async () => {
      await dialog.getByRole("button", { name: "Descargar" }).click();
    });
    expect(second.suggested).toMatch(SAFE_FILENAME);
    expect(second.suggested.endsWith(".jpg")).toBe(true);
    expectNoExifOrXmp(second.buffer);
    const white = await inspectImage(page, second.buffer);
    expect([white.width, white.height]).toEqual([1638, 2048]);
    expectColorClose(white.corner, [255, 255, 255], 3);
    expectColorClose(white.cornerFar, [255, 255, 255], 3);
    expectColorClose(white.center, [11, 15, 20], 8);
    await expect(dialog).toBeHidden();
  });

  test("WebP está disponible con calidad y conserva el alpha", async ({ page }) => {
    test.setTimeout(120_000);
    await bootToEditing(page);
    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await formatOption(dialog, "webp").click();
    await expect(dialog.locator('input[name="export-format"][value="webp"]')).toBeChecked();
    await expect(dialog.getByText("Sí (WebP)")).toBeVisible();
    await expect(dialog.getByText("240 × 300 px")).toBeVisible();
    await dialog.getByLabel("Calidad").fill("80");
    await expect(dialog.locator('output[for="export-quality"]')).toHaveText("80%");

    const { suggested, buffer } = await captureDownload(page, async () => {
      await dialog.getByRole("button", { name: "Descargar" }).click();
    });
    expect(suggested).toMatch(SAFE_FILENAME);
    expect(suggested.endsWith(".webp")).toBe(true);
    const chunks = webpChunks(buffer);
    expect(chunks).toContain("VP8X");
    expect(chunks).not.toContain("EXIF");
    expect(chunks).not.toContain("XMP ");
    expect(buffer.readUInt32LE(4) + 8).toBe(buffer.length);
    expectNoExifOrXmp(buffer);

    const image = await inspectImage(page, buffer);
    expect([image.width, image.height]).toEqual([240, 300]);
    expect(image.corner[3]).toBe(0);
    expect(image.cornerFar[3]).toBe(0);
    expect(image.upperSubject[3]).toBe(255);
    expectColorClose(image.center, [11, 15, 20], 10);
    await expect(dialog).toBeHidden();
  });

  test("error accionable, reintento y reducción automática si falla el codificador", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await bootToEditing(page);
    await page.evaluate(() => {
      const original = OffscreenCanvas.prototype.convertToBlob;
      const state = window as unknown as { __encodeSizes: number[][]; __encodeCalls: number };
      state.__encodeSizes = [];
      state.__encodeCalls = 0;
      OffscreenCanvas.prototype.convertToBlob = function (
        this: OffscreenCanvas,
        options?: ImageEncodeOptions,
      ) {
        state.__encodeCalls += 1;
        state.__encodeSizes.push([this.width, this.height]);
        if (state.__encodeCalls <= 4) {
          return Promise.reject(new Error("codificador ocupado"));
        }
        return original.call(this, options);
      };
    });

    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog.getByText("240 × 300 px")).toBeVisible();
    await dialog.getByRole("button", { name: "Descargar" }).click();

    const alert = dialog.getByRole("alert");
    await expect(alert).toBeVisible({ timeout: 15_000 });
    await expect(alert).toContainText("No se pudo generar el archivo");
    await expect(alert.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Usar 2048 px" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Descargado" })).toHaveCount(0);

    const failedSizes = await page.evaluate(
      () => (window as unknown as { __encodeSizes: number[][] }).__encodeSizes,
    );
    // El motor ya intentó reducir el lienzo antes de mostrar el error.
    expect(failedSizes).toEqual([
      [240, 300],
      [180, 225],
      [120, 150],
      [84, 105],
    ]);

    const { suggested, buffer } = await captureDownload(page, async () => {
      await alert.getByRole("button", { name: "Reintentar" }).click();
    });
    expect(suggested).toMatch(SAFE_FILENAME);
    const sizes = await page.evaluate(
      () => (window as unknown as { __encodeSizes: number[][] }).__encodeSizes,
    );
    expect(sizes).toHaveLength(5);
    expect(sizes[4]).toEqual([240, 300]);
    const png = pngInfo(buffer);
    expect([png.width, png.height]).toEqual([240, 300]);
    const image = await inspectImage(page, buffer);
    expect(image.corner[3]).toBe(0);
    expectColorClose(image.center, [11, 15, 20], 2);
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible();
  });

  test("Alta (16 MP) se reduce automáticamente ante límites de canvas tipo Safari/iOS", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await bootToEditing(page);
    await page.evaluate(() => {
      const Original = window.OffscreenCanvas;
      const state = window as unknown as { __canvasCalls: number[][] };
      state.__canvasCalls = [];
      window.OffscreenCanvas = new Proxy(Original, {
        construct(target, args) {
          const [width, height] = args as [number, number];
          state.__canvasCalls.push([width, height]);
          if (height > 2500) {
            throw new RangeError("canvas too large");
          }
          return Reflect.construct(target, args);
        },
      });
    });

    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await sizeOption(dialog, "high").click();
    // La UI nunca promete 4096 px: muestra el tamaño real acotado a 4096 y 16 MP.
    await expect(dialog.getByText("3276 × 4096 px")).toBeVisible();
    await expect(dialog.locator('input[name="export-size"][value="high"]')).toBeChecked();

    const { suggested, buffer } = await captureDownload(page, async () => {
      await dialog.getByRole("button", { name: "Descargar" }).click();
    });
    expect(suggested).toMatch(SAFE_FILENAME);
    expect(suggested.endsWith(".png")).toBe(true);
    const calls = await page.evaluate(
      () => (window as unknown as { __canvasCalls: number[][] }).__canvasCalls,
    );
    expect(calls).toEqual([
      [3276, 4096],
      [2457, 3072],
      [1638, 2048],
    ]);

    const png = pngInfo(buffer);
    expect([png.width, png.height]).toEqual([1638, 2048]);
    expect(Math.max(png.width, png.height)).toBeLessThanOrEqual(4096);
    expect(png.width * png.height).toBeLessThanOrEqual(16_000_000);
    const image = await inspectImage(page, buffer);
    expect(image.corner[3]).toBe(0);
    expectColorClose(image.center, [11, 15, 20], 2);

    const panel = page.getByRole("complementary", { name: "Panel del editor" });
    const reducedCopy = /Se redujo el tamaño a 1638 × 2048 px por los límites del navegador\./;
    await expect(panel.getByRole("heading", { name: "Descargado" })).toBeVisible();
    await expect(panel.getByText(reducedCopy)).toBeVisible();
    await expect(page.locator('[role="status"]').filter({ hasText: reducedCopy })).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  test("el diálogo y su estado de error cumplen WCAG A/AA (axe)", async ({ page }) => {
    test.setTimeout(120_000);
    await bootToEditing(page);

    const analyze = async () => {
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      return results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.map((node) => node.target),
      }));
    };

    await page.keyboard.press("Control+e");
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await formatOption(dialog, "jpg").click();
    await expect(dialog).toBeVisible();
    expect(await analyze()).toEqual([]);

    // Fuerza el estado de error para auditarlo también.
    await page.evaluate(() => {
      OffscreenCanvas.prototype.convertToBlob = () =>
        Promise.reject(new Error("codificador bloqueado"));
    });
    await dialog.getByRole("button", { name: "Descargar" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible({ timeout: 15_000 });
    expect(await analyze()).toEqual([]);
  });
});

test.describe("F12 · móvil", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("diálogo táctil, sin desbordar y con descarga real desde el bottom sheet", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await bootToEditing(page);

    const sheet = page.getByRole("dialog", { name: "Editar fondo" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Descargar PNG" }).tap();
    const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
    await expect(dialog).toBeVisible();

    const box = await dialog.boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(390);
    expect(box?.height ?? 0).toBeLessThanOrEqual(844 - 32 + 2);
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);

    for (const name of ["Descargar", "Cancelar"]) {
      const buttonBox = await dialog.getByRole("button", { name }).boundingBox();
      expect(buttonBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    for (const format of ["png", "jpg", "webp"] as const) {
      const cardBox = await formatOption(dialog, format).boundingBox();
      expect(cardBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // Cancelar cierra el diálogo sin exportar ni salir del editor.
    await dialog.getByRole("button", { name: "Cancelar" }).tap();
    await expect(dialog).toBeHidden();
    await expect(sheet).toBeVisible();

    await sheet.getByRole("button", { name: "Descargar PNG" }).tap();
    await expect(dialog).toBeVisible();
    const { suggested, buffer } = await captureDownload(page, async () => {
      await dialog.getByRole("button", { name: "Descargar" }).tap();
    });
    expect(suggested).toMatch(SAFE_FILENAME);
    const png = pngInfo(buffer);
    expect([png.width, png.height]).toEqual([240, 300]);
    const image = await inspectImage(page, buffer);
    expect(image.corner[3]).toBe(0);
    expectColorClose(image.center, [11, 15, 20], 2);

    await expect(sheet.getByRole("heading", { name: "Descargado" })).toBeVisible();
    await expect(sheet.getByText(suggested, { exact: true })).toBeVisible();
    await expect(
      page.locator('[role="status"]').filter({ hasText: `Descargado ${suggested}.` }),
    ).toBeVisible();
  });
});

test.describe("F12 · rendimiento, memoria y tiempo", () => {
  test("exportaciones repetidas sin fugas de object URLs y con heap acotado", async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(() => {
      const created: string[] = [];
      const revoked: string[] = [];
      const originalCreate = URL.createObjectURL.bind(URL);
      const originalRevoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (blob: Blob) => {
        const url = originalCreate(blob);
        created.push(url);
        return url;
      };
      URL.revokeObjectURL = (url: string) => {
        revoked.push(url);
        originalRevoke(url);
      };
      (
        window as unknown as { __objectUrls: { created: string[]; revoked: string[] } }
      ).__objectUrls = {
        created,
        revoked,
      };
    });

    await bootToEditing(page);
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
    const beforeUrls = await page.evaluate(
      () =>
        (window as unknown as { __objectUrls: { created: string[] } }).__objectUrls.created.length,
    );

    const formats = ["png", "jpg", "webp", "png", "jpg", "webp"] as const;
    const panel = page.getByRole("complementary", { name: "Panel del editor" });
    const durations: number[] = [];

    for (const [index, format] of formats.entries()) {
      if (index === 0) {
        await page.keyboard.press("Control+e");
      } else {
        await panel.getByRole("button", { name: "Descargar otra vez" }).click();
      }
      const dialog = page.getByRole("dialog", { name: EXPORT_DIALOG });
      await expect(dialog).toBeVisible();
      const formatLabel = format === "png" ? /PNG/ : format === "jpg" ? /JPG/ : /WebP/;
      await expect(dialog.getByRole("radio", { name: formatLabel })).toBeAttached();
      await formatOption(dialog, format).click();
      await sizeOption(dialog, "2048").click();
      if (format !== "png") {
        await dialog.getByLabel("Calidad").fill("80");
      }

      const started = Date.now();
      const { suggested, buffer } = await captureDownload(page, async () => {
        await dialog.getByRole("button", { name: "Descargar" }).click();
      });
      const elapsed = Date.now() - started;
      durations.push(elapsed);

      expect(suggested).toMatch(SAFE_FILENAME);
      expect(suggested.endsWith(`.${format}`)).toBe(true);
      if (format === "png") {
        const png = pngInfo(buffer);
        expect([png.width, png.height]).toEqual([1638, 2048]);
      } else if (format === "jpg") {
        expect(buffer.subarray(0, 3).toString("hex")).toBe("ffd8ff");
      } else {
        expect(webpChunks(buffer)).toContain("VP8X");
      }

      await expect(dialog).toBeHidden();
      await expect(panel.getByRole("heading", { name: "Descargado" })).toBeVisible();
      await expect(panel.getByText(suggested, { exact: true })).toBeVisible();
    }

    // Espera a la revocación diferida de las object URLs de cada descarga.
    await page.waitForTimeout(1300);
    const urlStats = await page.evaluate(() => {
      const state = (
        window as unknown as { __objectUrls: { created: string[]; revoked: string[] } }
      ).__objectUrls;
      return { created: [...state.created], revoked: [...state.revoked] };
    });
    const exportUrls = urlStats.created.slice(beforeUrls);
    expect(exportUrls).toHaveLength(formats.length);
    for (const url of exportUrls) {
      expect(url.startsWith("blob:")).toBe(true);
      expect(urlStats.revoked).toContain(url);
    }

    const afterHeap = await heapUsed();
    if (baselineHeap > 0 && afterHeap > 0) {
      expect(afterHeap - baselineHeap).toBeLessThan(40 * 1024 * 1024);
      test.info().annotations.push({
        type: "memoria",
        description: `heap JS ${(baselineHeap / 1048576).toFixed(1)} → ${(afterHeap / 1048576).toFixed(1)} MB tras 6 exportaciones`,
      });
    }
    const sorted = [...durations].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;
    expect(max).toBeLessThan(15_000);
    expect(median).toBeLessThan(5_000);
    test.info().annotations.push({
      type: "perf",
      description: `6 exportaciones 2048 px (PNG/JPG/WebP): mediana ${median} ms, máx ${max} ms`,
    });
  });
});
