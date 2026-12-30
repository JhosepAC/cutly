"use client";

import { useTheme } from "@/hooks/use-theme";
import { analytics } from "@/lib/analytics";

const labels = {
  system: "Tema: sistema",
  light: "Tema: claro",
  dark: "Tema: oscuro",
} as const;

export function ThemeToggle() {
  const { preference, cycle } = useTheme();

  function handleClick() {
    cycle();
    analytics.track({ name: "theme_change", props: { theme: preference } });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`${labels[preference]}. Cambiar tema`}
      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-sm)] px-2 text-sm font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
    >
      <span aria-hidden="true" className="text-base">
        {preference === "dark" ? "☾" : preference === "light" ? "☀" : "◐"}
      </span>
      <span className="hidden sm:inline">{labels[preference].replace("Tema: ", "Tema ")}</span>
    </button>
  );
}
