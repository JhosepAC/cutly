export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "cutly-theme";

export function parseTheme(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  if (preference === "system") {
    return prefersDark ? "dark" : "light";
  }

  return preference;
}

export function nextTheme(preference: ThemePreference): ThemePreference {
  if (preference === "system") {
    return "light";
  }
  if (preference === "light") {
    return "dark";
  }
  return "system";
}

export interface ThemeRoot {
  dataset: DOMStringMap;
  style: { colorScheme: string };
}

export function applyTheme(
  root: ThemeRoot,
  preference: ThemePreference,
  prefersDark: boolean,
): ResolvedTheme {
  const resolved = resolveTheme(preference, prefersDark);

  if (preference === "system") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = preference;
  }
  root.style.colorScheme = resolved;

  return resolved;
}

/**
 * Script bloqueante mínimo para aplicar el tema antes del primer paint y evitar
 * el destello claro/oscuro. No contiene datos de usuario más allá de la
 * preferencia local.
 */
export const themeScript = `(function(){try{var key="${THEME_STORAGE_KEY}";var stored=window.localStorage.getItem(key);var prefersDark=window.matchMedia("(prefers-color-scheme: dark)").matches;var preference=stored==="light"||stored==="dark"?stored:"system";var resolved=preference==="system"?(prefersDark?"dark":"light"):preference;if(preference==="system"){document.documentElement.removeAttribute("data-theme");}else{document.documentElement.setAttribute("data-theme",preference);}document.documentElement.style.colorScheme=resolved;}catch(error){}})();`;
