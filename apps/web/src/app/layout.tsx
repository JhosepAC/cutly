import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cutly",
  description: "Quita el fondo de tus imágenes y compón otras nuevas.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <body className="min-h-dvh bg-neutral-950 text-neutral-100 antialiased">{children}</body>
    </html>
  );
}
