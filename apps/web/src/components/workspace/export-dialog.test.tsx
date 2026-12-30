import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExportDialog, type ExportDialogProps } from "@/components/workspace/export-dialog";
import type { ExportErrorCopy } from "@/lib/export";

function renderDialog(overrides: Partial<ExportDialogProps> = {}) {
  const props: ExportDialogProps = {
    open: true,
    exporting: false,
    progress: 0,
    format: "png",
    size: "original",
    quality: 90,
    source: { width: 2048, height: 2560 },
    maxEdge: 4096,
    error: null,
    onFormatChange: vi.fn(),
    onSizeChange: vi.fn(),
    onQualityChange: vi.fn(),
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    onRetry: vi.fn(),
    onUse2048: vi.fn(),
    ...overrides,
  };
  const view = render(<ExportDialog {...props} />);
  return { props, ...view };
}

function expectControl<K extends keyof ExportDialogProps>(props: ExportDialogProps, key: K) {
  return props[key] as ReturnType<typeof vi.fn>;
}

describe("ExportDialog", () => {
  it("renders format options, sizes, summary and safe-name hint for PNG", () => {
    const { props } = renderDialog();

    expect(screen.getByRole("dialog", { name: "Descargar imagen" })).toBeInTheDocument();
    expect(screen.getByText("Exportar")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /PNG/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /JPG/ })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: /WebP/ })).not.toBeChecked();
    expect(screen.getByText("Recomendado")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Original" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "2048 px" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Alta (16 MP)" })).not.toBeChecked();

    expect(screen.getByText("Dimensiones")).toBeInTheDocument();
    expect(screen.getByText("2048 × 2560 px")).toBeInTheDocument();
    expect(screen.getByText("Peso estimado")).toBeInTheDocument();
    expect(screen.getByText("~2,9 MB")).toBeInTheDocument();
    expect(screen.getByText("Sí (transparencia)")).toBeInTheDocument();
    expect(
      screen.getByText(/Se eliminan los metadatos del original.*nombre del archivo se genera/),
    ).toBeInTheDocument();

    // PNG es sin pérdida: no muestra control de calidad.
    expect(screen.queryByLabelText("Calidad")).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descargar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(expectControl(props, "onConfirm")).toHaveBeenCalledTimes(1);
    expect(expectControl(props, "onClose")).toHaveBeenCalledTimes(1);
  });

  it("forwards format, size and quality changes", () => {
    const { props } = renderDialog();

    fireEvent.click(screen.getByRole("radio", { name: /JPG/ }));
    fireEvent.click(screen.getByRole("radio", { name: "2048 px" }));
    fireEvent.click(screen.getByRole("radio", { name: "Alta (16 MP)" }));

    expect(props.onFormatChange).toHaveBeenNthCalledWith(1, "jpg");
    expect(props.onSizeChange).toHaveBeenNthCalledWith(1, "2048");
    expect(props.onSizeChange).toHaveBeenNthCalledWith(2, "high");
  });

  it("shows the quality slider, flat transparency and estimates for JPG", () => {
    const { props } = renderDialog({
      format: "jpg",
      size: "original",
      quality: 80,
      source: { width: 400, height: 500 },
    });

    expect(screen.getByRole("radio", { name: /JPG/ })).toBeChecked();
    expect(screen.getByLabelText("Calidad")).toHaveValue("80");
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("No (fondo aplanado)")).toBeInTheDocument();
    expect(screen.getByText("400 × 500 px")).toBeInTheDocument();
    expect(screen.getByText("~21 KB")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Calidad"), { target: { value: "75" } });
    expect(props.onQualityChange).toHaveBeenCalledWith(75);
  });

  it("shows WebP transparency and updates dimensions per size", () => {
    renderDialog({
      format: "webp",
      size: "2048",
      quality: 90,
      source: { width: 2048, height: 2560 },
    });

    expect(screen.getByRole("radio", { name: /WebP/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: "2048 px" })).toBeChecked();
    expect(screen.getByText("Sí (WebP)")).toBeInTheDocument();
    expect(screen.getByText("1638 × 2048 px")).toBeInTheDocument();
    expect(screen.getByLabelText("Calidad")).toHaveValue("90");
  });

  it("shows the reduced 4096-edge dimensions for Alta (16 MP)", () => {
    renderDialog({ format: "png", size: "high", source: { width: 6000, height: 7500 } });
    expect(screen.getByText("3276 × 4096 px")).toBeInTheDocument();
  });

  it("clamps out-of-range quality and maxEdge props", () => {
    renderDialog({
      format: "jpg",
      quality: 10,
      maxEdge: 1024,
      source: { width: 2048, height: 2560 },
    });
    expect(screen.getByLabelText("Calidad")).toHaveValue("70");
    expect(screen.getByText("70%")).toBeInTheDocument();
  });

  it("shows real progress while exporting and only offers Cancelar", () => {
    const { props } = renderDialog({ exporting: true, progress: 55 });

    expect(screen.getByText("Preparando la descarga…")).toBeInTheDocument();
    expect(
      screen.getByText("Componiendo la imagen en tu navegador. No se sube nada."),
    ).toBeInTheDocument();
    const progressbar = screen.getByRole("progressbar", { name: "Progreso de exportación" });
    expect(progressbar).toHaveAttribute("aria-valuenow", "55");
    expect(screen.getByText("55 %")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Descargar" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(expectControl(props, "onClose")).toHaveBeenCalledTimes(1);
  });

  it("clamps progress for display", () => {
    const { rerender } = renderDialog({ exporting: true, progress: 150 });
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    rerender(
      <ExportDialog
        open
        exporting
        progress={-10}
        format="png"
        size="original"
        quality={90}
        source={{ width: 2048, height: 2560 }}
        error={null}
        onFormatChange={vi.fn()}
        onSizeChange={vi.fn()}
        onQualityChange={vi.fn()}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        onRetry={vi.fn()}
        onUse2048={vi.fn()}
      />,
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });

  it("shows an actionable error with retry and reduce actions", () => {
    const error: ExportErrorCopy = {
      title: "La imagen supera el límite del navegador",
      body: "Prueba con un tamaño menor, como 2048 px.",
      canRetry: true,
      canReduce: true,
    };
    const { props } = renderDialog({ error, size: "original" });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(error.title);
    expect(alert).toHaveTextContent(error.body);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    fireEvent.click(screen.getByRole("button", { name: "Usar 2048 px" }));
    expect(expectControl(props, "onRetry")).toHaveBeenCalledTimes(1);
    expect(expectControl(props, "onUse2048")).toHaveBeenCalledTimes(1);
  });

  it("hides Usar 2048 px when already at 2048 and hides actions for final errors", () => {
    const error: ExportErrorCopy = {
      title: "Formato no disponible",
      body: "Elige PNG o JPG.",
      canRetry: false,
      canReduce: true,
    };
    const { rerender, props } = renderDialog({ error, size: "2048" });
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usar 2048 px" })).not.toBeInTheDocument();

    rerender(
      <ExportDialog
        open
        exporting={false}
        progress={0}
        format="webp"
        size="original"
        quality={90}
        source={{ width: 400, height: 500 }}
        error={{ ...error, canReduce: true }}
        onFormatChange={vi.fn()}
        onSizeChange={vi.fn()}
        onQualityChange={vi.fn()}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        onRetry={vi.fn()}
        onUse2048={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Usar 2048 px" })).toBeInTheDocument();
    expect(props.error?.title).toBe(error.title);
  });

  it("moves focus to the progress heading and then to the error alert", () => {
    const { props, rerender } = renderDialog({ exporting: true, progress: 10 });
    const heading = screen.getByRole("heading", { name: "Preparando la descarga…" });
    expect(heading).toHaveFocus();

    const error: ExportErrorCopy = {
      title: "No se pudo exportar",
      body: "Inténtalo de nuevo.",
      canRetry: true,
      canReduce: false,
    };
    rerender(<ExportDialog {...props} exporting={false} error={error} />);
    expect(screen.getByRole("alert")).toHaveFocus();
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
