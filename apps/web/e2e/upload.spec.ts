import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  canvasImage,
  dragDataTransfer,
  expectLiveAssets,
  openDiagnostics,
  pasteImage,
  pickFile,
  withJpegOrientation,
} from "./support/upload";

const readyTitle = "Tu imagen está lista";

test.describe("F06 · carga y validación reales", () => {
  test("acepta un PNG del selector nativo y muestra la preview real", async ({ page }) => {
    await page.goto("/app");
    const png = await canvasImage(page, { width: 200, height: 150 });

    await pickFile(page, { name: "retrato.png", mimeType: "image/png", buffer: png });

    await expect(page.getByRole("heading", { name: readyTitle })).toBeVisible();
    await expect(page.getByRole("img", { name: "Vista previa de retrato.png" })).toBeVisible();
    await expect(page.getByText(/200 × 150 px/).first()).toBeVisible();
    await expectLiveAssets(page, 1);
  });

  test("acepta arrastrar y soltar y pegar desde el portapapeles", async ({ page }) => {
    await page.goto("/app");
    const png = await canvasImage(page, { width: 180, height: 120 });

    const transfer = await dragDataTransfer(page, {
      name: "arrastrada.png",
      mimeType: "image/png",
      buffer: png,
    });
    await page
      .getByRole("button", { name: /Arrastra una imagen aquí/ })
      .dispatchEvent("drop", { dataTransfer: transfer });
    await transfer.dispose();

    await expect(page.getByRole("heading", { name: readyTitle })).toBeVisible();
    await expect(page.getByText("arrastrada.png", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Empezar de nuevo" }).click();
    await expect(page.getByText("Lista para cargar")).toBeVisible();

    await pasteImage(page, { name: "pegada.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: readyTitle })).toBeVisible();
    await expect(page.getByText("pegada.png", { exact: true })).toBeVisible();
  });

  test("rechaza SVG y archivos por encima de 15 MB con copy accionable", async ({ page }) => {
    await page.goto("/app");

    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    await pickFile(page, { name: "icono.svg", mimeType: "image/svg+xml", buffer: svg });
    await expect(page.locator('[role="alert"]').filter({ hasText: "Los SVG" })).toContainText(
      "Los SVG no se aceptan.",
    );
    await expectLiveAssets(page, 0);

    const oversized = Buffer.alloc(15_728_641);
    await pickFile(page, { name: "enorme.png", mimeType: "image/png", buffer: oversized });
    await expect(page.locator('[role="alert"]').filter({ hasText: "15 MB" })).toContainText(
      "La imagen supera los 15 MB.",
    );
  });

  test("corrige la orientación EXIF antes de previsualizar", async ({ page }) => {
    await page.goto("/app");
    const jpeg = await canvasImage(page, {
      width: 240,
      height: 160,
      type: "image/jpeg",
      quality: 0.92,
    });

    await pickFile(page, {
      name: "orientada.jpg",
      mimeType: "image/jpeg",
      buffer: withJpegOrientation(jpeg, 6),
    });

    await expect(page.getByRole("heading", { name: readyTitle })).toBeVisible();
    // El original es 240×160; con orientación 6 se ve 160×240.
    await expect(page.getByText(/160 × 240 px/).first()).toBeVisible();
  });

  test("reemplaza la imagen sin acumular assets y no filtra URLs en 20 ciclos", async ({
    page,
  }) => {
    await page.goto("/app");
    await openDiagnostics(page);
    const png = await canvasImage(page, { width: 64, height: 64 });

    for (let cycle = 0; cycle < 20; cycle += 1) {
      await pickFile(page, {
        name: `ciclo-${cycle}.png`,
        mimeType: "image/png",
        buffer: png,
      });
      await expect(page.getByRole("heading", { name: readyTitle })).toBeVisible();
      await expect(page.getByText(`ciclo-${cycle}.png`, { exact: true })).toBeVisible();
      await expectLiveAssets(page, 1);

      await page.getByRole("button", { name: "Empezar de nuevo" }).click();
      await expect(page.getByText("Lista para cargar")).toBeVisible();
      await expectLiveAssets(page, 0);
    }
  });

  test("el workspace con imagen cumple WCAG A/AA", async ({ page }) => {
    await page.goto("/app");
    const png = await canvasImage(page, { width: 160, height: 160 });
    await pickFile(page, { name: "a11y.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("heading", { name: readyTitle })).toBeVisible();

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
