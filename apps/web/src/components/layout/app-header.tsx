"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { TextLink } from "@/components/ui/text-link";

export function AppHeader() {
  const pathname = usePathname();
  const isWorkspace = pathname.startsWith("/app");

  return (
    <header className="sticky top-0 z-[var(--z-header)] border-b border-line bg-canvas/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 w-full max-w-[var(--container-max)] items-center gap-2 px-[var(--container-pad)]">
        <Link
          href="/"
          className="mr-auto inline-flex min-h-11 min-w-11 items-center gap-2 rounded-[var(--radius-sm)] text-lg font-bold tracking-tight text-ink"
        >
          <span aria-hidden="true" className="size-3 rounded-full bg-brand" />
          cutly
        </Link>

        {isWorkspace ? (
          <span className="hidden rounded-[var(--radius-full)] border border-line px-3 py-1 text-xs font-semibold tracking-wide text-ink-secondary uppercase sm:inline">
            Editor
          </span>
        ) : (
          <nav aria-label="Navegación principal" className="flex items-center">
            <TextLink href="/#como-funciona" variant="nav" className="hidden sm:inline-flex">
              Cómo funciona
            </TextLink>
            <TextLink href="/privacidad" variant="nav">
              Privacidad
            </TextLink>
          </nav>
        )}

        <ThemeToggle />

        {!isWorkspace ? (
          <Link
            href="/app"
            className="ml-1 hidden min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] bg-brand px-4 text-sm font-semibold text-brand-ink hover:bg-brand-hover sm:inline-flex"
          >
            Subir imagen
          </Link>
        ) : null}
      </div>
    </header>
  );
}
