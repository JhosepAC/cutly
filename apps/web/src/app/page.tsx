export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-medium tracking-widest text-emerald-400 uppercase">Cutly</p>
      <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
        Quita el fondo. Compón el encuadre.
      </h1>
      <p className="text-lg text-pretty text-neutral-400">
        Esqueleto de F03: la interfaz de producto se construye a partir de F04.
      </p>
      <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
        <div className="rounded-lg border border-neutral-800 p-4">
          <dt className="text-neutral-500">Estado</dt>
          <dd className="mt-1 font-medium">En construcción</dd>
        </div>
        <div className="rounded-lg border border-neutral-800 p-4">
          <dt className="text-neutral-500">Health</dt>
          <dd className="mt-1 font-medium">
            <a className="underline underline-offset-4" href="/api/v1/health">
              /api/v1/health
            </a>
          </dd>
        </div>
      </dl>
    </main>
  );
}
