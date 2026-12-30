"use client";

import dynamic from "next/dynamic";

/**
 * Carga diferida del editor (F14): la ruta `/app` solo descarga el shell y el
 * resto de la aplicación; el chunk del editor se pide cuando hace falta.
 */
export const Workspace = dynamic(
  () => import("@/components/workspace/workspace").then((module) => module.Workspace),
  {
    ssr: false,
    loading: () => <WorkspaceLoading />,
  },
);

export function WorkspaceLoading() {
  return (
    <main id="contenido" className="pb-28 lg:pb-16">
      <div
        role="status"
        aria-live="polite"
        className="mx-auto flex w-full max-w-[var(--container-max)] items-center justify-center px-[var(--container-pad)] py-16"
      >
        <p className="rounded-[var(--radius-md)] border border-line bg-panel px-4 py-3 text-sm text-ink-secondary">
          Cargando editor…
        </p>
      </div>
    </main>
  );
}
