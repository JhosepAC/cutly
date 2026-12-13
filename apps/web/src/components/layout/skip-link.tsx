export function SkipLink() {
  return (
    <a
      href="#contenido"
      className="sr-only z-[var(--z-skip)] rounded-[var(--radius-sm)] bg-brand px-4 py-3 font-semibold text-brand-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      Saltar al contenido
    </a>
  );
}
