import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Privacidad",
  description:
    "Qué pasa con tu imagen en Cutly: procesamiento en memoria, sin cuentas y sin retención por defecto.",
};

export default function PrivacyPage() {
  return (
    <main id="contenido" className="py-12 sm:py-16">
      <Container narrow>
        <Badge tone="info">Aviso informativo · texto legal definitivo en F15</Badge>
        <h1 className="mt-4 text-[length:var(--text-h1)] leading-[var(--text-h1-line)] font-semibold tracking-[var(--text-h1-tracking)] text-balance text-ink">
          Qué pasa con tu imagen
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">
          Procesamos tu imagen en memoria para separar el sujeto y componer el fondo. El archivo
          original no se sube a un almacenamiento permanente.
        </p>

        <ul className="mt-8 space-y-3 rounded-[var(--radius-lg)] border border-line bg-panel p-6 text-sm text-ink-secondary">
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            No pedimos cuenta, correo ni teléfono.
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            No usamos tus imágenes para entrenar modelos.
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            No enviamos la imagen a proveedores externos sin tu consentimiento explícito.
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            Los logs no contienen la imagen ni el nombre del archivo.
          </li>
        </ul>

        <h2 className="mt-10 text-xl font-semibold text-ink">Qué guarda tu navegador</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Solo la preferencia de tema (<code>cutly-theme</code>) en almacenamiento local. No hay
          cookies de analítica, píxeles de seguimiento ni scripts de terceros. La analítica de F06
          es una cola local con eventos permitidos y sin datos personales.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">Límites de esta demo</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          En F06 la carga, la validación, la orientación EXIF y la vista previa son reales y
          locales; el recorte con IA y la composición siguen simulados. Cuando exista el flujo
          completo (F08+), esta página se completará con la política definitiva, plazos de
          conservación y base legal.
        </p>

        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
          >
            Volver al inicio
          </Link>
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
          >
            Abrir la demo
          </Link>
        </div>
      </Container>
    </main>
  );
}
