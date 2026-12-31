import { expect, test } from "@playwright/test";
import { expectNoAxeViolations } from "./support/accessibility";

const pages = [
  { path: "/", name: "landing" },
  { path: "/app", name: "workspace" },
  { path: "/privacidad", name: "privacidad" },
  { path: "/terminos", name: "terminos" },
  { path: "/accesibilidad", name: "accesibilidad" },
  { path: "/offline", name: "offline" },
  { path: "/esta-ruta-no-existe", name: "404" },
] as const;

for (const target of pages) {
  test(`axe: ${target.name} has no WCAG 2.2 AA violations`, async ({ page }) => {
    await page.goto(target.path);
    if (target.path === "/app") {
      await expect(page.getByText("Lista para cargar")).toBeVisible();
    }

    await expectNoAxeViolations(page);
  });
}
