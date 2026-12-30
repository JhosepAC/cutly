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

  it("traps Tab and Shift+Tab inside the dialog", () => {
    render(
      <Dialog
        open
        title="Trampa de foco"
        onClose={() => undefined}
        footer={<button type="button">Seguir</button>}
      >
        <button type="button">Acción</button>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog");
    const action = screen.getByRole("button", { name: "Acción" });
    const last = screen.getByRole("button", { name: "Seguir" });

    expect(dialog).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(action).toHaveFocus();

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(action).toHaveFocus();

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  it("keeps focus and uses the latest onClose when its identity changes", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(
      <Dialog open title="Estable" onClose={first} footer={<button type="button">Seguir</button>}>
        <p>Contenido</p>
      </Dialog>,
    );
    const button = screen.getByRole("button", { name: "Seguir" });
    button.focus();

    rerender(
      <Dialog open title="Estable" onClose={second} footer={<button type="button">Seguir</button>}>
        <p>Contenido</p>
      </Dialog>,
    );
    expect(button).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("generates unique accessible titles for simultaneous dialogs", () => {
    render(
      <>
        <Dialog open title="Primero" onClose={() => undefined}>
          <p>Uno</p>
        </Dialog>
        <Dialog open title="Segundo" onClose={() => undefined}>
          <p>Dos</p>
        </Dialog>
      </>,
    );

    const [first, second] = screen.getAllByRole("dialog");
    expect(first).toHaveAccessibleName("Primero");
    expect(second).toHaveAccessibleName("Segundo");
    expect(first?.getAttribute("aria-labelledby")).not.toBe(
      second?.getAttribute("aria-labelledby"),
    );
  });
});
