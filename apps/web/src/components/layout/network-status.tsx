"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/** Banner global de red. No sustituye al estado `offline` de la máquina. */
export function NetworkStatus() {
  const [online, setOnline] = useState(true);
  const [showRestored, setShowRestored] = useState(false);

  useEffect(() => {
    const initial = window.setTimeout(() => setOnline(navigator.onLine), 0);

    function handleOffline() {
      setOnline(false);
      setShowRestored(false);
    }

    function handleOnline() {
      setOnline(true);
      setShowRestored(true);
      window.setTimeout(() => setShowRestored(false), 5000);
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (online && !showRestored) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-line bg-warning-bg px-[var(--container-pad)] py-2 text-center text-sm text-warning"
    >
      {online ? (
        "Conexión restablecida. El resultado sigue disponible."
      ) : (
        <>
          <strong>Sin conexión.</strong> Puedes seguir editando y exportar el resultado que ya
          tienes.{" "}
          <Link href="/offline" className="underline underline-offset-4">
            Ver opciones
          </Link>
        </>
      )}
    </div>
  );
}
