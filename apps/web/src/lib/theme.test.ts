import { describe, expect, it, vi } from "vitest";
import {
  applyTheme,
  nextTheme,
  parseTheme,
  resolveTheme,
  themeScript,
  THEME_STORAGE_KEY,
  type ThemeRoot,
} from "@/lib/theme";

function root(): ThemeRoot {
  return { dataset: {}, style: { colorScheme: "" } };
}

describe("theme helpers", () => {
  it("parses only known preferences", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("system")).toBe("system");
    expect(parseTheme("sepia")).toBe("system");
    expect(parseTheme(null)).toBe("system");
  });

  it("resolves system against the media query", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("cycles system -> light -> dark -> system", () => {
    expect(nextTheme("system")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
  });

  it("applies an explicit theme to the root", () => {
    const element = root();
    const resolved = applyTheme(element, "dark", false);

    expect(resolved).toBe("dark");
    expect(element.dataset.theme).toBe("dark");
    expect(element.style.colorScheme).toBe("dark");
  });

  it("uses the media query and removes data-theme for system", () => {
    const element = root();
    element.dataset.theme = "dark";
    const resolved = applyTheme(element, "system", false);

    expect(resolved).toBe("light");
    expect(element.dataset.theme).toBeUndefined();
    expect(element.style.colorScheme).toBe("light");
  });

  it("ships a blocking script with the storage key", () => {
    expect(themeScript).toContain(THEME_STORAGE_KEY);
    expect(themeScript).toContain("prefers-color-scheme");
    expect(themeScript).toContain("document.documentElement");
  });

  it("is safe to execute as the inline bootstrap script", () => {
    const setAttribute = vi.fn();
    const removeAttribute = vi.fn();
    const doc = {
      documentElement: {
        setAttribute,
        removeAttribute,
        style: { colorScheme: "" },
      },
    };

    expect(() =>
      new Function("document", "window", themeScript)(doc, {
        localStorage: { getItem: () => null },
        matchMedia: () => ({ matches: true }),
      }),
    ).not.toThrow();

    expect(removeAttribute).toHaveBeenCalledWith("data-theme");
    expect(doc.documentElement.style.colorScheme).toBe("dark");
  });
});
