import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AccessibilityPage from "@/app/accesibilidad/page";
import PrivacyPage from "@/app/privacidad/page";
import TermsPage from "@/app/terminos/page";

describe("páginas legales F15", () => {
  it("la política de privacidad documenta datos, cookies, retención y subprocesadores", () => {
    render(<PrivacyPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Qué pasa con tu imagen");
    expect(screen.getByText(/Última actualización: 28 de diciembre de 2026/)).toBeInTheDocument();
    const emailLinks = screen.getAllByRole("link", { name: "privacidad@cutly.app" });
    expect(emailLinks.length).toBeGreaterThan(0);
    for (const link of emailLinks) {
      expect(link).toHaveAttribute("href", "mailto:privacidad@cutly.app");
    }
    expect(screen.getByText("cutly_sid")).toBeInTheDocument();
    expect(screen.getByText("cutly_csrf")).toBeInTheDocument();
    expect(screen.getByText(/máximo 30 días/)).toBeInTheDocument();
    expect(screen.getByText(/Vercel Inc\./)).toBeInTheDocument();
    expect(screen.getByText(/Fly\.io, Inc\./)).toBeInTheDocument();
    expect(screen.getByText(/Cloudflare, Inc\./)).toBeInTheDocument();
    const termsLinks = screen.getAllByRole("link", { name: "Términos de uso" });
    expect(termsLinks.length).toBeGreaterThan(0);
    for (const link of termsLinks) {
      expect(link).toHaveAttribute("href", "/terminos");
    }
  });

  it("los términos cubren uso aceptable, cuotas, contenido e IA", () => {
    render(<TermsPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Condiciones para usar Cutly",
    );
    expect(screen.getByText(/4 MiB/)).toBeInTheDocument();
    expect(screen.getByText(/10 peticiones por hora/)).toBeInTheDocument();
    expect(screen.getByText(/no las usamos para entrenar modelos/i)).toBeInTheDocument();
    expect(screen.getByText(/consentimiento explícito/).parentElement?.textContent).toBeTruthy();
    const privacyLinks = screen.getAllByRole("link", { name: "Política de privacidad" });
    expect(privacyLinks.length).toBeGreaterThan(0);
    for (const link of privacyLinks) {
      expect(link).toHaveAttribute("href", "/privacidad");
    }
  });

  it("la declaración de accesibilidad documenta compromiso, compatibilidad y limitaciones", () => {
    render(<AccessibilityPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Accesibilidad de Cutly");
    expect(screen.getByText(/Última actualización: 29 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/WCAG\) 2\.2/)).toBeInTheDocument();
    expect(screen.getByText(/parcialmente conforme/)).toBeInTheDocument();
    expect(screen.getByText(/Safari 16\.4/)).toBeInTheDocument();
    expect(screen.getByText(/Pruebas manuales pendientes:/)).toBeInTheDocument();
    const contact = screen.getByRole("link", { name: "privacidad@cutly.app" });
    expect(contact).toHaveAttribute("href", "mailto:privacidad@cutly.app?subject=Accesibilidad");
    const privacyLinks = screen.getAllByRole("link", { name: "Política de privacidad" });
    expect(privacyLinks.length).toBeGreaterThan(0);
    for (const link of privacyLinks) {
      expect(link).toHaveAttribute("href", "/privacidad");
    }
  });
});
