import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppChrome } from "@/components/layout/app-chrome";
import { AppHeader } from "@/components/layout/app-header";
import { Container, Section } from "@/components/layout/container";
import { NetworkStatus } from "@/components/layout/network-status";
import { SiteFooter } from "@/components/layout/site-footer";
import { SkipLink } from "@/components/layout/skip-link";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn() }));
const { cycle } = vi.hoisted(() => ({ cycle: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname }));

vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ preference: "dark", resolved: "dark", setPreference: vi.fn(), cycle }),
}));

describe("layout primitives", () => {
  it("renders the skip link to the main content", () => {
    render(<SkipLink />);
    expect(screen.getByRole("link", { name: "Saltar al contenido" })).toHaveAttribute(
      "href",
      "#contenido",
    );
  });

  it("renders a footer with legal and health links", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "Privacidad" })).toHaveAttribute("href", "/privacidad");
    expect(screen.getByRole("link", { name: "Términos" })).toHaveAttribute("href", "/terminos");
    expect(screen.getByRole("link", { name: "Accesibilidad" })).toHaveAttribute(
      "href",
      "/accesibilidad",
    );
    expect(screen.getByRole("link", { name: "Estado del servicio" })).toHaveAttribute(
      "href",
      "/api/v1/health",
    );
  });

  it("wraps content in a container and section", () => {
    render(
      <Section id="bloque">
        <Container narrow>Contenido</Container>
      </Section>,
    );
    expect(screen.getByText("Contenido")).toBeInTheDocument();
    expect(document.getElementById("bloque")).toBeInTheDocument();
  });
});

describe("ThemeToggle", () => {
  afterEach(() => cycle.mockClear());

  it("shows the current theme and cycles it", () => {
    render(<ThemeToggle />);
    const button = screen.getByRole("button", { name: /Tema: oscuro. Cambiar tema/ });
    fireEvent.click(button);
    expect(cycle).toHaveBeenCalledTimes(1);
  });
});

describe("AppHeader", () => {
  it("shows marketing navigation outside the workspace", () => {
    usePathname.mockReturnValue("/");
    render(<AppHeader />);

    expect(screen.getByRole("navigation", { name: "Navegación principal" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Subir imagen" })).toHaveAttribute("href", "/app");
    expect(screen.queryByText("Editor")).not.toBeInTheDocument();
  });

  it("shows the editor context inside the workspace", () => {
    usePathname.mockReturnValue("/app");
    render(<AppHeader />);

    expect(screen.getByText("Editor")).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Navegación principal" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Subir imagen" })).not.toBeInTheDocument();
  });
});

describe("NetworkStatus", () => {
  it("announces offline and restored states", async () => {
    render(<NetworkStatus />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent(window, new Event("offline"));
    expect(await screen.findByRole("status")).toHaveTextContent("Sin conexión.");

    fireEvent(window, new Event("online"));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Conexión restablecida."),
    );
  });
});

describe("AppChrome", () => {
  it("renders the marketing footer on public pages", () => {
    usePathname.mockReturnValue("/privacidad");
    render(
      <AppChrome>
        <main>Contenido público</main>
      </AppChrome>,
    );

    expect(screen.getByText("Contenido público")).toBeInTheDocument();
    expect(screen.getByText("Recorta con IA. Compón con intención.")).toBeInTheDocument();
  });

  it("hides the marketing footer in the workspace", () => {
    usePathname.mockReturnValue("/app");
    render(
      <AppChrome>
        <main>Editor</main>
      </AppChrome>,
    );

    expect(screen.queryByText("Recorta con IA. Compón con intención.")).not.toBeInTheDocument();
  });
});
