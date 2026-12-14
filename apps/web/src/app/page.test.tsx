import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import { clearPendingUpload, takePendingUpload } from "@/lib/image/pending-upload";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

describe("HomePage", () => {
  beforeEach(() => {
    push.mockClear();
    clearPendingUpload();
  });

  it("renders the hero heading", () => {
    render(<HomePage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Quita el fondo. Elige el contexto.",
    );
  });

  it("marks the real upload phase and hands the file to the workspace", () => {
    render(<HomePage />);

    expect(screen.getByText("F06 · carga y validación reales")).toBeInTheDocument();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(push).toHaveBeenCalledWith("/app");
    expect(takePendingUpload()?.name).toBe("foto.png");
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
