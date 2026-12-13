import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  { path: "/", name: "landing" },
  { path: "/app", name: "workspace" },
  { path: "/privacidad", name: "privacidad" },
  { path: "/offline", name: "offline" },
  { path: "/esta-ruta-no-existe", name: "404" },
] as const;

for (const target of pages) {
  test(`axe: ${target.name} has no WCAG A/AA violations`, async ({ page }) => {
    await page.goto(target.path);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    expect(
      results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.map((node) => node.target),
      })),
    ).toEqual([]);
  });
}
