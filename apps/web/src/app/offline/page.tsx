import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Sin conexión",
  description: "Puedes seguir editando y exportar el resultado que ya tienes.",
};

export default function OfflinePage() {
  return (
    <main id="contenido" tabIndex={-1} className="py-16 outline-none">
      <Container
        narrow
        className="rounded-[var(--radius-xl)] border border-line bg-panel p-8 text-center sm:p-12"
      >
        <Badge tone="warning">Sin conexión</Badge>
        <h1 className="mt-4 text-[length:var(--text-h2)] leading-[var(--text-h2-line)] font-semibold tracking-[var(--text-h2-tracking)] text-ink">
          Sigues dentro
        </h1>
        <p className="mx-auto mt-3 max-w-md text-ink-secondary">
          Puedes seguir editando y exportar el resultado que ya tienes. La imagen no se pierde por
          perder la red.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-brand px-5 font-semibold text-brand-ink hover:bg-brand-hover"
          >
            Volver al editor
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-line-strong px-5 font-semibold text-ink hover:bg-subtle"
          >
            Ir al inicio
          </Link>
        </div>
        <p className="mt-6 text-xs text-ink-muted">
          Si la conexión vuelve, el aviso desaparece. En F06 la red se puede simular desde las
          herramientas de demo.
        </p>
      </Container>
    </main>
  );
}
