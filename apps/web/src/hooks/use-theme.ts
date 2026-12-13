"use client";

import { useCallback, useEffect, useState } from "react";
import {
  applyTheme,
  nextTheme,
  parseTheme,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(DARK_QUERY).matches
    : false;
}

export interface UseThemeResult {
  readonly preference: ThemePreference;
  readonly resolved: ResolvedTheme;
  readonly setPreference: (preference: ThemePreference) => void;
  readonly cycle: () => void;
}

export function useTheme(): UseThemeResult {
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const [prefersDark, setPrefersDark] = useState(false);

  useEffect(() => {
    const stored = parseTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
    const prefers = systemPrefersDark();
    applyTheme(document.documentElement, stored, prefers);

    // El estado inicial es "system" para que el HTML del servidor coincida. La
    // preferencia guardada se aplica en el siguiente tick para no provocar un
    // setState síncrono dentro del efecto (regla react-hooks de F05).
    const timer = window.setTimeout(() => {
      setPreferenceState(stored);
      setPrefersDark(prefers);
    }, 0);

    if (typeof window.matchMedia !== "function") {
      return () => window.clearTimeout(timer);
    }

    const query = window.matchMedia(DARK_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setPrefersDark(event.matches);
    };

    query.addEventListener("change", onChange);
    return () => {
      window.clearTimeout(timer);
      query.removeEventListener("change", onChange);
    };
  }, []);

  useEffect(() => {
    applyTheme(document.documentElement, preference, prefersDark);
  }, [preference, prefersDark]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Almacenamiento bloqueado: el tema sigue funcionando en esta pestaña.
    }
  }, []);

  const cycle = useCallback(() => {
    setPreferenceState((current) => {
      const next = nextTheme(current);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Idem: no es un fallo funcional.
      }
      return next;
    });
  }, []);

  return {
    preference,
    resolved: resolveTheme(preference, prefersDark),
    setPreference,
    cycle,
  };
}
