import Link from "next/link";
import { Container } from "@/components/layout/container";

export default function NotFound() {
  return (
    <main id="contenido" tabIndex={-1} className="py-16 outline-none">
      <Container
        narrow
        className="rounded-[var(--radius-xl)] border border-line bg-panel p-8 text-center sm:p-12"
      >
        <p className="text-sm font-semibold tracking-[0.12em] text-link uppercase">Error 404</p>
        <h1 className="mt-3 text-[length:var(--text-h1)] leading-[var(--text-h1-line)] font-semibold tracking-[var(--text-h1-tracking)] text-ink">
          No encontramos esta página
        </h1>
        <p className="mx-auto mt-3 max-w-md text-ink-secondary">
          Puede que el enlace esté mal escrito o que la página aún no exista. La demo y la landing
          siguen disponibles.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-brand px-5 font-semibold text-brand-ink hover:bg-brand-hover"
          >
            Volver al inicio
          </Link>
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-line-strong px-5 font-semibold text-ink hover:bg-subtle"
          >
            Abrir la demo
          </Link>
        </div>
      </Container>
    </main>
  );
}
