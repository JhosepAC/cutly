import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dropzone } from "@/components/ui/dropzone";
import { InlineError } from "@/components/ui/inline-error";
import { LiveRegion } from "@/components/ui/live-region";
import { Spinner } from "@/components/ui/spinner";
import { StageList } from "@/components/ui/stage-list";
import { StatusBar } from "@/components/ui/status-bar";
import { TextLink } from "@/components/ui/text-link";

describe("Button", () => {
  it("handles clicks and variants", () => {
    const onClick = vi.fn();
    render(
      <Button variant="secondary" size="large" block onClick={onClick}>
        Acción
      </Button>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Acción" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("disables while loading and announces busy state", () => {
    render(<Button loading>Guardando</Button>);

    const button = screen.getByRole("button", { name: "Guardando" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("respects an explicit disabled state", () => {
    render(<Button disabled>No disponible</Button>);
    expect(screen.getByRole("button", { name: "No disponible" })).toBeDisabled();
  });

  it("keeps at least a 44 px touch target in every size", () => {
    render(
      <>
        <Button>Normal</Button>
        <Button size="compact">Compacto</Button>
        <Button size="large">Grande</Button>
        <Button size="icon" aria-label="Icono">
          ×
        </Button>
      </>,
    );
    for (const name of ["Normal", "Compacto", "Grande", "Icono"]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toMatch(/min-h-11|min-h-13|size-11/);
      expect(button.className).toMatch(/min-w-11|size-11/);
    }
  });
});

describe("Badge, Spinner and TextLink", () => {
  it("renders a badge tone", () => {
    render(<Badge tone="success">Listo</Badge>);
    expect(screen.getByText("Listo")).toBeInTheDocument();
  });

  it("hides the spinner from assistive technology", () => {
    const { container } = render(<Spinner size="lg" />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("renders a link with its destination", () => {
    render(
      <TextLink href="/privacidad" variant="standalone">
        Privacidad
      </TextLink>,
    );
    expect(screen.getByRole("link", { name: "Privacidad" })).toHaveAttribute("href", "/privacidad");
  });
});

describe("StatusBar and LiveRegion", () => {
  it("announces the status politely", () => {
    render(<StatusBar label="Resultado listo" tone="success" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Resultado listo");
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("renders an assertive live region when requested", () => {
    render(<LiveRegion message="El recorte falló" politeness="assertive" />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "assertive");
  });

  it("exposes a stable id and updates its text without remounting", () => {
    const { rerender } = render(<LiveRegion id="live-region" message="Primero" />);
    const region = document.getElementById("live-region");
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveTextContent("Primero");

    rerender(<LiveRegion id="live-region" message="Segundo" />);
    expect(document.getElementById("live-region")).toBe(region);
    expect(region).toHaveTextContent("Segundo");
  });
});

describe("InlineError", () => {
  it("focuses the recovery action and triggers it", () => {
    const onAction = vi.fn();
    render(
      <InlineError title="No pudimos abrir la imagen" actionLabel="Elegir otro" onAction={onAction}>
        Prueba con JPG, PNG o WebP.
      </InlineError>,
    );

    const action = screen.getByRole("button", { name: "Elegir otro" });
    expect(action).toHaveFocus();
    fireEvent.click(action);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("does not steal focus when disabled", () => {
    render(
      <InlineError
        title="Error"
        actionLabel="Reintentar"
        onAction={() => undefined}
        focusAction={false}
      >
        Texto
      </InlineError>,
    );

    expect(screen.getByRole("button", { name: "Reintentar" })).not.toHaveFocus();
  });
});

describe("StageList", () => {
  it("marks completed and current stages", () => {
    render(<StageList current="removing" />);

    expect(screen.getByText("Quitando el fondo")).toHaveTextContent("(en curso)");
    expect(screen.getByText("Subiendo la copia")).toHaveTextContent("(completada)");
    expect(screen.getByText("Refinando bordes")).not.toHaveTextContent("(en curso)");
  });

  it("marks all stages done at the final stage", () => {
    render(<StageList current="done" />);
    expect(screen.getAllByText("(completada)")).toHaveLength(5);
  });
});

describe("Dropzone", () => {
  const file = new File([new Uint8Array([1, 2, 3])], "foto.png", { type: "image/png" });

  it("opens the native picker with click and reads the selected file", () => {
    const onFile = vi.fn();
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    const { container } = render(
      <Dropzone
        title="Arrastra una imagen aquí"
        hint="o elige un archivo"
        meta="JPG · 15 MB"
        onFile={onFile}
      />,
    );

    const zone = screen.getByRole("button", { name: /Arrastra una imagen aquí/ });
    fireEvent.click(zone);
    expect(click).toHaveBeenCalledTimes(1);

    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    fireEvent.change(input as HTMLInputElement, { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
    click.mockRestore();
  });

  it("accepts files dropped on the area", () => {
    const onFile = vi.fn();
    render(
      <Dropzone
        title="Arrastra una imagen aquí"
        hint="o elige un archivo"
        meta="JPG · 15 MB"
        onFile={onFile}
      />,
    );

    const zone = screen.getByRole("button", { name: /Arrastra una imagen aquí/ });
    fireEvent.dragOver(zone, { dataTransfer: { files: [file], dropEffect: "copy" } });
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
  });

  it("blocks activation and drop while disabled", () => {
    const onFile = vi.fn();
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    render(
      <Dropzone
        title="Arrastra una imagen aquí"
        hint="o elige un archivo"
        meta="JPG · 15 MB"
        onFile={onFile}
        disabled
      />,
    );

    const zone = screen.getByRole("button", { name: /Arrastra una imagen aquí/ });
    expect(zone).toBeDisabled();
    fireEvent.click(zone);
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(click).not.toHaveBeenCalled();
    expect(onFile).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("announces reading progress while busy", () => {
    render(
      <Dropzone
        title="Arrastra una imagen aquí"
        hint="o elige un archivo"
        meta="JPG · 15 MB"
        onFile={vi.fn()}
        busy
        progress={0.42}
      />,
    );

    expect(screen.getByRole("progressbar", { name: "Progreso de lectura" })).toHaveAttribute(
      "aria-valuenow",
      "42",
    );
    expect(screen.getByText("42 %")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Arrastra una imagen aquí/ })).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });
});
