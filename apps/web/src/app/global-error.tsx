"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error]", error.digest ?? "sin-digest");
  }, [error.digest]);

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          background: "#0b0f14",
          color: "#f7f8f6",
          fontFamily: "system-ui, sans-serif",
          padding: "24px",
        }}
      >
        <main tabIndex={-1} style={{ maxWidth: "32rem", textAlign: "center", outline: "none" }}>
          <p style={{ letterSpacing: "0.12em", textTransform: "uppercase", color: "#f87171" }}>
            Error crítico
          </p>
          <h1 style={{ fontSize: "2rem", lineHeight: 1.1, margin: "12px 0" }}>
            Cutly no pudo cargar
          </h1>
          <p style={{ color: "#c7d2d9" }}>
            El fallo ocurrió antes de montar la interfaz. Puedes reintentar.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "20px",
              minHeight: "44px",
              padding: "0 20px",
              borderRadius: "12px",
              border: 0,
              background: "#c6f24e",
              color: "#0b0f14",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reintentar
          </button>
          {error.digest ? (
            <p style={{ marginTop: "20px", fontSize: "0.75rem", color: "#94a3b8" }}>
              Referencia: {error.digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
