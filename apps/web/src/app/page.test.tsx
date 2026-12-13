import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

describe("HomePage", () => {
  beforeEach(() => push.mockClear());

  it("renders the hero heading", () => {
    render(<HomePage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Quita el fondo. Elige el contexto.",
    );
  });

  it("marks the demo and opens the workspace from the dropzone", () => {
    render(<HomePage />);

    expect(screen.getByText("Demo F05 · mocks")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Arrastra una imagen aquí/ }));
    expect(push).toHaveBeenCalledWith("/app");
  });

  it("links to the workspace from the calls to action", () => {
    render(<HomePage />);

    const links = screen.getAllByRole("link", { name: "Subir imagen" });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "/app");
    }
  });

  it("includes the privacy link and FAQ", () => {
    render(<HomePage />);

    expect(screen.getByRole("link", { name: "Leer el aviso de privacidad" })).toHaveAttribute(
      "href",
      "/privacidad",
    );
    expect(screen.getByText("¿Qué formatos acepta?")).toBeInTheDocument();
    expect(screen.getByText("¿Necesito crear una cuenta?")).toBeInTheDocument();
  });
});
