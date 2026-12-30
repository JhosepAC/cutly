import Link from "next/link";
import { Container } from "@/components/layout/container";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-subtle py-10">
      <Container className="flex flex-col gap-6 text-sm text-ink-secondary sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <p className="text-base font-bold text-ink">cutly</p>
          <p>Recorta con IA. Compón con intención.</p>
          <p className="text-xs text-ink-muted">
            Beta · sin cuentas, sin retención de imágenes · 2026
          </p>
        </div>
        <nav aria-label="Enlaces legales y de estado" className="flex flex-wrap gap-x-4 gap-y-1">
          <Link
            className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-4"
            href="/privacidad"
          >
            Privacidad
          </Link>
          <Link
            className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-4"
            href="/terminos"
          >
            Términos
          </Link>
          <Link
            className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-4"
            href="/accesibilidad"
          >
            Accesibilidad
          </Link>
          <Link
            className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-4"
            href="/offline"
          >
            Modo sin conexión
          </Link>
          <a
            className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-4"
            href="/api/v1/health"
          >
            Estado del servicio
          </a>
        </nav>
      </Container>
    </footer>
  );
}
