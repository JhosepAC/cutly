import { expect, test } from "@playwright/test";
import { canvasImage, pickFile } from "./support/upload";

test("landing exposes the shell, navigation and theme control", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Quita el fondo");
  await expect(page.getByRole("link", { name: "Cómo funciona" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Privacidad" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Accesibilidad" })).toBeVisible();
  await expect(page.getByText("F06 · carga y validación reales")).toBeVisible();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();

  const theme = page.getByRole("button", { name: /Cambiar tema/ });
  await expect(theme).toBeVisible();
  const before = await theme.getAttribute("aria-label");
  await theme.click();
  await expect(theme).not.toHaveAttribute("aria-label", before ?? "");
});

test("privacy, terms, accessibility, offline and 404 pages are reachable", async ({ page }) => {
  await page.goto("/privacidad");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Qué pasa con tu imagen");

  await page.goto("/terminos");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Condiciones para usar Cutly");

  await page.goto("/accesibilidad");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accesibilidad de Cutly");

  await page.goto("/offline");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sigues dentro");

  await page.goto("/esta-ruta-no-existe");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No encontramos esta página");
});

test("config endpoint serves the contract with a cache header", async ({ request }) => {
  const response = await request.get("/api/v1/config");

  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("public, max-age=300");
  expect(response.headers()["x-request-id"]).toBeTruthy();

  const body = (await response.json()) as {
    version: string;
    limits: { maxUploadBytes: number };
    features: Record<string, boolean>;
  };
  expect(body.version).toBe("1.0.0");
  expect(body.limits.maxUploadBytes).toBe(4_194_304);
  expect(Object.keys(body.features).sort()).toEqual([
    "aiBackgrounds",
    "idempotency",
    "managedFallback",
  ]);
});

test("workspace completes the real upload and simulated composition", async ({ page }) => {
  await page.goto("/app");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Editor de Cutly");
  await expect(page.getByText("F06", { exact: true })).toBeVisible();

  const png = await canvasImage(page, { width: 200, height: 150 });
  await pickFile(page, { name: "flujo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();

  await page.getByRole("button", { name: "Quitar fondo" }).click();
  await expect(page.getByRole("heading", { name: "Quitando el fondo (simulado)" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resultado simulado" })).toBeVisible({
    timeout: 10_000,
  });

  await page.getByRole("button", { name: "Editar fondo" }).click();
  await page.getByRole("button", { name: "Lima" }).click();
  await expect(page.getByText(/Fondo aplicado/)).toBeVisible();

  await page.getByRole("button", { name: "Descargar PNG" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Descargar imagen" });
  await expect(exportDialog).toBeVisible();
  await exportDialog.getByRole("button", { name: "Descargar" }).click();
  await expect(page.getByRole("heading", { name: "Descargado" })).toBeVisible({ timeout: 10_000 });
});

test("workspace error, rate limit and offline are simulated with exits", async ({ page }) => {
  await page.goto("/app");
  await page.getByText(/Herramientas de demo/).click();

  const png = await canvasImage(page, { width: 160, height: 120 });
  await pickFile(page, { name: "errores.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar fondo" }).click();

  await page.getByRole("button", { name: "Forzar error", exact: true }).click();
  await expect(page.getByRole("heading", { name: "El recorte no terminó" })).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("heading", { name: "Quitando el fondo (simulado)" })).toBeVisible();

  await page.getByRole("button", { name: "Forzar límite (20 s)" }).click();
  await expect(page.getByRole("heading", { name: "Espera un momento" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Reintentar en 00:/ })).toBeDisabled();
  await page.getByRole("button", { name: "Cambiar imagen" }).click();

  await pickFile(page, { name: "otra.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("heading", { name: "Tu imagen está lista" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar fondo" }).click();
  await page.getByRole("button", { name: "Simular sin conexión" }).click();
  await expect(page.getByText("Sigues dentro")).toBeVisible();
  await page.getByRole("button", { name: "Reintentar conexión" }).click();
  await expect(page.getByRole("heading", { name: "Quitando el fondo (simulado)" })).toBeVisible();
});
