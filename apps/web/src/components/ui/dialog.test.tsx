import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "@/components/ui/dialog";

function Harness({ onClose }: { readonly onClose?: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Dialog
        open={open}
        title="¿Salir sin descargar?"
        onClose={() => {
          setOpen(false);
          onClose?.();
        }}
        footer={<button type="button">Seguir editando</button>}
      >
        <p>Perderás los cambios.</p>
      </Dialog>
    </div>
  );
}

describe("Dialog", () => {
  it("does not render when closed", () => {
    render(
      <Dialog open={false} title="Cerrado" onClose={() => undefined}>
        {null}
      </Dialog>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("traps initial focus and closes with Escape", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveAttribute("aria-modal", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes from the backdrop", () => {
    const onClose = vi.fn();
    const { container } = render(
      <Dialog open title="Privacidad" onClose={onClose}>
        <p>Contenido</p>
      </Dialog>,
    );

    const backdrop = container.querySelector('[aria-hidden="true"]');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop as Element);

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
