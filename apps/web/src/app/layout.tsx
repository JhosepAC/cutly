import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { AppChrome } from "@/components/layout/app-chrome";
import { SkipLink } from "@/components/layout/skip-link";
import { themeScript } from "@/lib/theme";
import "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Cutly — Quita el fondo. Elige el contexto.",
    template: "%s · Cutly",
  },
  description: "Quita el fondo de tus imágenes y compón otras nuevas.",
  applicationName: "Cutly",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f14" },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-canvas text-ink antialiased">
        <noscript>
          <div
            role="alert"
            className="border-b border-danger bg-danger-bg px-[var(--container-pad)] py-3 text-center text-sm text-danger"
          >
            <strong>Cutly necesita JavaScript.</strong> La carga, la edición y la exportación de
            imágenes ocurren en tu navegador. Activa JavaScript o prueba con un navegador que lo
            permita para usar el editor.
          </div>
        </noscript>
        <SkipLink />
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
