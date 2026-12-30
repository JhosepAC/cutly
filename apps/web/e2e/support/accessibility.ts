import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

/** Reglas axe alineadas con WCAG 2.2 AA (incluye target-size de 2.5.8). */
export const WCAG_22_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA_TAGS).analyze();
  expect(
    results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

/** Avanza con Tab (o Shift+Tab) hasta que el elemento indicado tenga el foco. */
export async function pressUntilFocused(
  page: Page,
  target: Locator,
  key: "Tab" | "Shift+Tab" = "Tab",
  limit = 160,
): Promise<void> {
  for (let index = 0; index < limit; index += 1) {
    await page.keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
  }
  throw new Error(`No se alcanzó el elemento enfocable con ${key} tras ${limit} pulsaciones`);
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  expect(metrics.documentWidth, "scrollWidth del documento").toBeLessThanOrEqual(
    metrics.viewportWidth + 1,
  );
  expect(metrics.bodyWidth, "scrollWidth del body").toBeLessThanOrEqual(metrics.viewportWidth + 1);
}

export async function expectActiveElementHasVisibleOutline(page: Page): Promise<void> {
  const outline = await page.evaluate(() => {
    const element = document.activeElement;
    if (!(element instanceof HTMLElement)) {
      return null;
    }
    const style = getComputedStyle(element);
    return {
      tag: element.tagName,
      label: element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 60),
      style: style.outlineStyle,
      width: Number.parseFloat(style.outlineWidth),
      color: style.outlineColor,
    };
  });
  expect(outline).not.toBeNull();
  expect(outline?.style, `outline de ${outline?.tag} (${outline?.label})`).not.toBe("none");
  expect(outline?.width ?? 0).toBeGreaterThanOrEqual(2);
  expect(outline?.color).not.toBe("rgba(0, 0, 0, 0)");
}

export interface SmallTarget {
  readonly tag: string;
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Devuelve controles visibles por debajo de 44×44 px. Excluye enlaces en línea
 * dentro de prosa (excepción de 2.5.8) y controles `sr-only`, cuyos labels
 * asociados se miden como objetivo real.
 */
export async function findSmallTargets(page: Page): Promise<SmallTarget[]> {
  return page.evaluate(() => {
    const interactiveSelector = [
      "a[href]",
      "button",
      "summary",
      "select",
      "textarea",
      "[role='tab']",
      "[role='button']",
      "[role='slider']",
      "input:not([type='hidden'])",
    ].join(",");

    function isHidden(element: Element): boolean {
      if (element.closest("[hidden], [inert], [aria-hidden='true']")) {
        return true;
      }
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") {
        return true;
      }
      const rect = element.getBoundingClientRect();
      return rect.width < 1 || rect.height < 1;
    }

    const candidates = new Set<HTMLElement>();
    for (const element of Array.from(document.querySelectorAll<HTMLElement>(interactiveSelector))) {
      if (isHidden(element)) {
        continue;
      }
      if (element.classList.contains("sr-only")) {
        const label = element.closest("label");
        if (label) {
          candidates.add(label);
        }
        continue;
      }
      if (
        element.tagName === "A" &&
        getComputedStyle(element).display === "inline" &&
        element.closest("p, li, td, dd")
      ) {
        continue;
      }
      candidates.add(element);
    }
    for (const label of Array.from(
      document.querySelectorAll<HTMLLabelElement>(
        "label:has(input[type='radio'], input[type='checkbox'])",
      ),
    )) {
      if (!isHidden(label)) {
        candidates.add(label);
      }
    }

    return Array.from(candidates)
      .filter((element) => !isHidden(element))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          label:
            element.getAttribute("aria-label") ??
            element.textContent?.replace(/\s+/g, " ").trim().slice(0, 60) ??
            "",
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
        };
      })
      .filter((target) => target.width < 44 || target.height < 44);
  });
}

export async function duplicateIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll<HTMLElement>("[id]")).map(
      (element) => element.id,
    );
    return Array.from(new Set(ids.filter((id, index) => ids.indexOf(id) !== index)));
  });
}

/** Abre el panel de edición en móvil (bottom sheet) si está cerrado. */
export async function ensureEditorPanelOpen(page: Page): Promise<void> {
  const start = page.getByRole("button", { name: "Quitar fondo" });
  const openSheet = page
    .getByRole("navigation", { name: "Acciones del editor" })
    .getByRole("button", { name: "Abrir editor" });
  await expect(start.or(openSheet).first()).toBeVisible();
  if (await start.isVisible()) {
    return;
  }
  await openSheet.click();
}
