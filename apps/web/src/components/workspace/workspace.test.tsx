import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/workspace";
import { workspaceStore } from "@/lib/state/store";

vi.mock("@/hooks/use-app-config", async () => {
  const { defaultAppConfig } = await import("@/lib/config/schema");
  return {
    useAppConfig: () => ({
      config: defaultAppConfig,
      status: "ready",
      error: null,
      reload: vi.fn(),
    }),
  };
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function chooseSample() {
  fireEvent.click(screen.getByRole("button", { name: "Usar imagen de ejemplo" }));
  advance(900);
}

function finishProcessing() {
  // Cada etapa se programa desde un efecto; hay que dejar correr React entre
  // temporizadores para que el siguiente se registre.
  for (let step = 0; step < 5; step += 1) {
    advance(650);
  }
  advance(600);
}

function finishExport() {
  for (let step = 0; step < 11; step += 1) {
    advance(180);
  }
  advance(300);
}

function goToResult() {
  chooseSample();
  fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
  finishProcessing();
}

describe("Workspace", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    workspaceStore.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("completes the full mocked flow from upload to export", () => {
    render(<Workspace />);

    expect(screen.getByText("Demo lista")).toBeInTheDocument();
    chooseSample();
    expect(screen.getByRole("heading", { name: "Tu imagen está lista" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    expect(screen.getByRole("heading", { name: "Quitando el fondo" })).toBeInTheDocument();
    finishProcessing();
    expect(screen.getByRole("heading", { name: "Fondo eliminado" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    expect(screen.getByRole("heading", { name: "Editando el fondo" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));
    expect(screen.getByText(/Fondo aplicado/)).toBeInTheDocument();

    const panel = screen.getByRole("complementary", { name: "Panel del editor" });
    fireEvent.click(within(panel).getByRole("button", { name: "Nueva imagen" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("¿Salir sin descargar?");
    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(screen.getByRole("heading", { name: "Editando el fondo" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    expect(screen.getByRole("heading", { name: "Descargar imagen" })).toBeInTheDocument();
    finishExport();
    expect(screen.getByRole("heading", { name: "Descargado" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Crear otra imagen" }));
    expect(screen.getByText("Demo lista")).toBeInTheDocument();
  });

  it("validates invalid and oversized mock files", () => {
    render(<Workspace />);

    fireEvent.click(screen.getByRole("button", { name: "Probar archivo inválido" }));
    expect(screen.getByRole("heading", { name: "Validando el archivo" })).toBeInTheDocument();
    advance(900);
    expect(screen.getByRole("heading", { name: "Elige otra imagen" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No podemos leer este archivo.");

    fireEvent.click(screen.getByRole("button", { name: "Elegir otro" }));
    fireEvent.click(screen.getByRole("button", { name: "Probar archivo de 18 MB" }));
    advance(900);
    expect(screen.getByRole("alert")).toHaveTextContent("Esta imagen supera los 15 MB.");
  });

  it("recovers from a forced processing error", () => {
    render(<Workspace />);
    chooseSample();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));

    fireEvent.click(screen.getByRole("button", { name: "Forzar error" }));
    expect(screen.getByRole("heading", { name: "El recorte no terminó" })).toBeInTheDocument();
    expect(screen.getByText("req_demo_8f2c")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    finishProcessing();
    expect(screen.getByRole("heading", { name: "Fondo eliminado" })).toBeInTheDocument();
  });

  it("shows a rate limit with countdown and an exit", () => {
    render(<Workspace />);
    chooseSample();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));

    fireEvent.click(screen.getByRole("button", { name: "Forzar límite (20 s)" }));
    expect(screen.getByRole("heading", { name: "Espera un momento" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reintentar en 00:20/ })).toBeDisabled();

    advance(1_000);
    expect(screen.getByRole("button", { name: /Reintentar en 00:19/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Cambiar imagen" }));
    expect(screen.getByText("Demo lista")).toBeInTheDocument();
  });

  it("simulates and recovers from an offline state", () => {
    render(<Workspace />);
    goToResult();

    fireEvent.click(screen.getByRole("button", { name: "Simular sin conexión" }));
    expect(screen.getByText("Sigues dentro")).toBeInTheDocument();
    expect(screen.getAllByText(/Sin conexión/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar conexión" }));
    expect(screen.getByRole("heading", { name: "Fondo eliminado" })).toBeInTheDocument();
  });

  it("compares before and after without losing the composition", () => {
    render(<Workspace />);
    goToResult();

    fireEvent.click(screen.getByRole("button", { name: "Comparar antes / después" }));
    expect(screen.getByRole("heading", { name: "Antes / Después" })).toBeInTheDocument();

    const range = screen.getByRole("slider", { name: "Posición del tirador" });
    fireEvent.change(range, { target: { value: "35" } });
    expect(range).toHaveValue("35");
    expect(range).toHaveAttribute("aria-valuetext", "35 %");

    fireEvent.click(screen.getByRole("button", { name: "Volver al editor" }));
    expect(screen.getByRole("heading", { name: "Editando el fondo" })).toBeInTheDocument();
  });

  it("resets the demo and reports rejected transitions", () => {
    render(<Workspace />);

    act(() => {
      workspaceStore.dispatch({ type: "processing_succeeded" });
    });

    expect(screen.getByText(/processing_succeeded desde idle/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reiniciar demo" }));
    expect(screen.getByText(/ninguna/)).toBeInTheDocument();
  });

  it("cancels processing without losing the image", () => {
    render(<Workspace />);
    chooseSample();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar y conservar la imagen" }));

    expect(screen.getByRole("heading", { name: "Tu imagen está lista" })).toBeInTheDocument();
    expect(screen.getByText(/Procesamiento cancelado/)).toBeInTheDocument();
    advance(4_000);
    expect(screen.queryByText(/Procesamiento cancelado/)).not.toBeInTheDocument();
  });
});
