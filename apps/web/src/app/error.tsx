"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  useEffect(() => {
    // Sin PII: solo el digest que genera Next.js.
    console.error("[app-error]", error.digest ?? "sin-digest");
  }, [error.digest]);

  return (
    <main id="contenido" tabIndex={-1} className="py-16 outline-none">
      <div className="mx-auto w-full max-w-3xl px-[var(--container-pad)]">
        <div className="rounded-[var(--radius-xl)] border border-line bg-panel p-8 text-center sm:p-12">
          <p className="text-sm font-semibold tracking-[0.12em] text-danger uppercase">Error 500</p>
          <h1 className="mt-3 text-[length:var(--text-h1)] leading-[var(--text-h1-line)] font-semibold tracking-[var(--text-h1-tracking)] text-ink">
            Algo se rompió por nuestra parte
          </h1>
          <p className="mx-auto mt-3 max-w-md text-ink-secondary">
            El error no afecta a tu archivo: la carga y la vista previa ocurren en tu navegador.
            Puedes reintentar o volver al inicio.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[var(--radius-md)] bg-brand px-5 font-semibold text-brand-ink hover:bg-brand-hover"
            >
              Reintentar
            </button>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-line-strong px-5 font-semibold text-ink hover:bg-subtle"
            >
              Volver al inicio
            </Link>
          </div>
          {error.digest ? (
            <p className="mt-6 text-xs text-ink-muted">
              Referencia técnica: <code>{error.digest}</code>
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
