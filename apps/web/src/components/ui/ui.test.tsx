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
  it("activates with click, Enter and Space", () => {
    const onActivate = vi.fn();
    render(
      <Dropzone
        title="Arrastra una imagen aquí"
        hint="o elige un archivo"
        meta="JPG · 15 MB"
        onActivate={onActivate}
      />,
    );

    const zone = screen.getByRole("button", { name: /Arrastra una imagen aquí/ });
    fireEvent.click(zone);
    fireEvent.keyDown(zone, { key: "Enter" });
    fireEvent.keyDown(zone, { key: " " });
    fireEvent.keyDown(zone, { key: "a" });

    expect(onActivate).toHaveBeenCalledTimes(3);
  });

  it("blocks activation while disabled", () => {
    const onActivate = vi.fn();
    render(
      <Dropzone
        title="Arrastra una imagen aquí"
        hint="o elige un archivo"
        meta="JPG · 15 MB"
        onActivate={onActivate}
        disabled
      />,
    );

    const zone = screen.getByRole("button", { name: /Arrastra una imagen aquí/ });
    expect(zone).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(zone);
    fireEvent.keyDown(zone, { key: "Enter" });
    expect(onActivate).not.toHaveBeenCalled();
  });
});
