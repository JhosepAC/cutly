import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceStage } from "@/components/workspace/workspace-stage";
import { defaultAppConfig, type AppConfig } from "@/lib/config/schema";
import type { MockImage, WorkspaceState } from "@/lib/state/machine";

const image: MockImage = {
  id: "mock-portrait",
  name: "retrato-estudio.jpg",
  width: 2048,
  height: 2560,
  bytes: 3_400_000,
  type: "image/jpeg",
};

const composition = { image, background: { kind: "transparent" } as const, dirty: false };

const states: Record<string, WorkspaceState> = {
  idle: { status: "idle" },
  validating: { status: "validating", image },
  invalid: { status: "invalid", image, reason: "format" },
  ready: { status: "ready", image },
  processing: { status: "processing", image, stage: "removing", longRunning: false },
  result: { status: "result", ...composition },
  editing: { status: "editing", ...composition, dirty: true },
  comparing: { status: "comparing", ...composition },
  exporting: { status: "exporting", ...composition, progress: 40 },
  exported: { status: "exported", ...composition },
  error: {
    status: "error",
    image,
    error: { code: "processing_failed", requestId: "req_demo" },
  },
  offline: { status: "offline", returnTo: { status: "result", ...composition } },
  unsaved: { status: "unsaved", returnTo: { status: "editing", ...composition, dirty: true } },
};

function renderPanel(state: WorkspaceState, config: AppConfig = defaultAppConfig) {
  const dispatch = vi.fn();
  const notify = vi.fn();
  render(<WorkspacePanel state={state} config={config} dispatch={dispatch} notify={notify} />);
  return { dispatch, notify };
}

describe("WorkspacePanel", () => {
  it("offers the three mock file entries from idle", () => {
    const { dispatch } = renderPanel(states.idle as WorkspaceState);

    fireEvent.click(screen.getByRole("button", { name: "Usar imagen de ejemplo" }));
    fireEvent.click(screen.getByRole("button", { name: "Probar archivo inválido" }));
    fireEvent.click(screen.getByRole("button", { name: "Probar archivo de 18 MB" }));

    expect(dispatch).toHaveBeenCalledTimes(3);
    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: "select_file",
      image: expect.objectContaining({ id: "mock-portrait" }),
    });
  });

  it("can cancel validation", () => {
    const { dispatch } = renderPanel(states.validating as WorkspaceState);
    expect(screen.getByText("Validando el archivo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "reset" });
  });

  it("shows actionable errors for invalid files", () => {
    renderPanel({ status: "invalid", image, reason: "size" });
    expect(screen.getByRole("alert")).toHaveTextContent("Esta imagen supera los 15 MB.");
  });

  it("starts processing from a ready image", () => {
    const { dispatch } = renderPanel(states.ready as WorkspaceState);
    expect(screen.getByText("retrato-estudio.jpg")).toBeInTheDocument();
    expect(screen.getByText(/2048 × 2560 px/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "start_processing" });
  });

  it("shows stages and the slow warning while processing", () => {
    const { dispatch } = renderPanel({
      status: "processing",
      image,
      stage: "removing",
      longRunning: true,
    });

    expect(screen.getByRole("heading", { name: "Quitando el fondo" })).toBeInTheDocument();
    expect(screen.getByText(/Está tardando un poco más/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar y conservar la imagen" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "processing_cancelled" });
  });

  it("offers edit, compare and download from a result", () => {
    const { dispatch } = renderPanel(states.result as WorkspaceState);

    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Comparar antes / después" }));
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));

    expect(dispatch).toHaveBeenNthCalledWith(1, { type: "edit" });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: "compare" });
    expect(dispatch).toHaveBeenNthCalledWith(3, { type: "open_export" });
  });

  it("applies every background kind and warns when AI is disabled", () => {
    const { dispatch, notify } = renderPanel(states.editing as WorkspaceState);

    fireEvent.click(screen.getByRole("button", { name: "Sin fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));
    fireEvent.click(screen.getByRole("button", { name: "Atardecer" }));
    fireEvent.click(
      within(screen.getByRole("group", { name: "Fondos curados" })).getByRole("button", {
        name: "Papel",
      }),
    );
    fireEvent.change(screen.getByLabelText("Color personalizado"), {
      target: { value: "#123456" },
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "transparent" },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "color", value: "#c6f24e" },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "gradient", value: "linear-gradient(135deg, #f5b7a1, #c6f24e)" },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "library", id: "paper" },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "color", value: "#123456" },
    });
    expect(notify).toHaveBeenCalled();
    expect(screen.getByText(/aiBackgrounds/)).toBeInTheDocument();
  });

  it("enables the AI background behind its feature flag", () => {
    const config: AppConfig = {
      ...defaultAppConfig,
      features: { ...defaultAppConfig.features, aiBackgrounds: true },
    };
    const { dispatch } = renderPanel(states.editing as WorkspaceState, config);

    expect(screen.getByText("Activo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usar fondo IA de ejemplo" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: {
        kind: "ai",
        prompt: "Estudio minimalista con luz cálida y sombras suaves",
      },
    });
  });

  it("compares and exports from the editor", () => {
    const { dispatch } = renderPanel(states.editing as WorkspaceState);
    fireEvent.click(screen.getByRole("button", { name: "Comparar antes / después" }));
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    fireEvent.click(screen.getByRole("button", { name: "Nueva imagen" }));

    expect(dispatch).toHaveBeenCalledWith({ type: "compare" });
    expect(dispatch).toHaveBeenCalledWith({ type: "open_export" });
    expect(dispatch).toHaveBeenCalledWith({ type: "request_new_image" });
  });

  it("returns from comparison", () => {
    const { dispatch } = renderPanel(states.comparing as WorkspaceState);
    fireEvent.click(screen.getByRole("button", { name: "Volver al editor" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "back_to_edit" });
  });

  it("shows determinate export progress and can cancel", () => {
    const { dispatch } = renderPanel(states.exporting as WorkspaceState);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "export_cancelled" });
  });

  it("offers download again, start over and keep editing", () => {
    const { dispatch } = renderPanel(states.exported as WorkspaceState);

    fireEvent.click(screen.getByRole("button", { name: "Descargar otra vez" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear otra imagen" }));
    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));

    expect(dispatch).toHaveBeenCalledWith({ type: "open_export" });
    expect(dispatch).toHaveBeenCalledWith({ type: "request_new_image" });
    expect(dispatch).toHaveBeenCalledWith({ type: "edit" });
  });

  it("recovers from a processing error", () => {
    const { dispatch } = renderPanel(states.error as WorkspaceState);
    expect(screen.getByText("req_demo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cambiar imagen" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "retry" });
    expect(dispatch).toHaveBeenCalledWith({ type: "reset" });
  });

  it("disables retry while the rate limit is active", () => {
    renderPanel({ status: "rateLimited", image, retryAt: Date.now() + 20_000 });
    expect(screen.getByRole("button", { name: /Reintentar en 00:(19|20)/ })).toBeDisabled();
  });

  it("enables retry when the countdown is over", () => {
    const { dispatch } = renderPanel({ status: "rateLimited", image, retryAt: Date.now() - 1_000 });
    expect(screen.getByText("Ya puedes reintentar.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "retry" });
  });

  it("offers a way back while offline", () => {
    const { dispatch } = renderPanel(states.offline as WorkspaceState);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar conexión" }));
    fireEvent.click(screen.getByRole("button", { name: "Volver al inicio" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "go_online" });
    expect(dispatch).toHaveBeenCalledWith({ type: "reset" });
  });

  it("explains the unsaved dialog state", () => {
    renderPanel(states.unsaved as WorkspaceState);
    expect(screen.getByText("¿Salir sin descargar?")).toBeInTheDocument();
  });
});

describe("WorkspaceStage", () => {
  it("prompts for an image when idle", () => {
    render(<WorkspaceStage />);
    expect(screen.getByText(/Elige una imagen de demostración/)).toBeInTheDocument();
  });

  it("renders the composition caption and background", () => {
    render(
      <WorkspaceStage
        image={image}
        background={{ kind: "color", value: "#c6f24e" }}
        label="retrato de ejemplo"
      />,
    );
    expect(screen.getByText("retrato de ejemplo")).toBeInTheDocument();
    expect(screen.getByText(/Color #C6F24E/)).toBeInTheDocument();
  });

  it("renders the comparison slider", () => {
    render(<WorkspaceStage image={image} comparing />);
    const slider = screen.getByRole("slider", { name: "Posición del tirador" });
    fireEvent.change(slider, { target: { value: "80" } });
    expect(slider).toHaveValue("80");
    expect(screen.getByText("Antes")).toBeInTheDocument();
    expect(screen.getByText("Después")).toBeInTheDocument();
  });
});
