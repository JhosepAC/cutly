import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceStage } from "@/components/workspace/workspace-stage";
import { formatClock } from "@/components/workspace/workspace-panel";
import { defaultAppConfig, type AppConfig } from "@/lib/config/schema";
import { createHistory, pushHistory } from "@/lib/composition/history";
import { initialComposition, type CompositionDoc, type Background } from "@/lib/composition/model";
import type { ExportResult } from "@/lib/export";
import type { PendingImage, WorkspaceState } from "@/lib/state/machine";
import { makeSourceImage, pngBytes, svgBytes } from "@/test-support/images";

const image = makeSourceImage({
  name: "retrato-estudio.png",
  width: 2048,
  height: 2560,
  bytes: 3_400_000,
  type: "image/png",
});
const pending: PendingImage = { name: "retrato-estudio.png", bytes: 3_400_000 };
const composition = {
  image,
  background: { kind: "transparent" } as const,
  transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: false },
  history: createHistory(initialComposition()),
  dirty: false,
};

const states: Record<string, WorkspaceState> = {
  idle: { status: "idle" },
  validating: { status: "validating", file: pending },
  invalid: { status: "invalid", file: pending, reason: "format" },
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
  rateLimited: { status: "rateLimited", image, retryAt: Date.now() + 20_000 },
  offline: { status: "offline", returnTo: { status: "result", ...composition } },
  unsaved: { status: "unsaved", returnTo: { status: "editing", ...composition, dirty: true } },
};

function renderPanel(
  state: WorkspaceState,
  config: AppConfig = defaultAppConfig,
  uploadProgress: number | null = null,
  extra: {
    readonly uploadedBackgrounds?: Readonly<
      Record<string, { url: string; name: string; width: number; height: number }>
    >;
  } = {},
) {
  const dispatch = vi.fn();
  const notify = vi.fn();
  const onFile = vi.fn();
  const onUploadBackground = vi.fn();
  const view = render(
    <WorkspacePanel
      state={state}
      config={config}
      dispatch={dispatch}
      notify={notify}
      onFile={onFile}
      uploadProgress={uploadProgress}
      uploadedBackgrounds={extra.uploadedBackgrounds ?? {}}
      onUploadBackground={onUploadBackground}
    />,
  );
  return { dispatch, notify, onFile, onUploadBackground, ...view };
}

function editingStateWithHistory(
  present: CompositionDoc,
  past: readonly CompositionDoc[],
  future: readonly CompositionDoc[] = [],
) {
  let history = createHistory(past[0] ?? initialComposition());
  for (const doc of past.slice(1)) {
    history = pushHistory(history, doc);
  }
  history = pushHistory(history, present);
  return {
    status: "editing",
    image,
    background: present.background,
    transform: present.transform,
    history: { ...history, future },
    dirty: true,
  } satisfies WorkspaceState;
}

describe("WorkspacePanel", () => {
  it("offers a real dropzone from idle", () => {
    const { onFile } = renderPanel(states.idle as WorkspaceState);
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" });

    expect(screen.getByRole("button", { name: /Arrastra una imagen aquí/ })).toBeInTheDocument();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
  });

  it("shows the pending file, progress and can cancel validation", () => {
    const { dispatch } = renderPanel(states.validating as WorkspaceState, defaultAppConfig, 0.35);
    expect(screen.getByText("retrato-estudio.png")).toBeInTheDocument();
    expect(screen.getByText(/3,4 MB/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Progreso de lectura" })).toHaveAttribute(
      "aria-valuenow",
      "35",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "reset" });
  });

  it("shows actionable errors for invalid files", () => {
    renderPanel({ status: "invalid", file: pending, reason: "size" });
    expect(screen.getByRole("alert")).toHaveTextContent("La imagen supera los 15 MB.");
    expect(screen.getByRole("button", { name: /Prueba con otra imagen/ })).toBeInTheDocument();
  });

  it("renders every invalid reason without throwing", () => {
    for (const reason of [
      "format",
      "svg",
      "heic",
      "animated",
      "size",
      "pixels",
      "dimensions",
      "damaged",
    ] as const) {
      const { unmount } = render(
        <WorkspacePanel
          state={{ status: "invalid", file: pending, reason }}
          config={defaultAppConfig}
          dispatch={vi.fn()}
          notify={vi.fn()}
          onFile={vi.fn()}
        />,
      );
      expect(screen.getByRole("alert")).toBeInTheDocument();
      unmount();
    }
  });

  it("starts processing and can replace the image from ready", () => {
    const { dispatch, onFile } = renderPanel(states.ready as WorkspaceState);
    expect(screen.getByText("retrato-estudio.png")).toBeInTheDocument();
    expect(screen.getByText(/2048 × 2560 px/)).toBeInTheDocument();
    expect(screen.getByText(/PNG/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "start_processing" });

    const file = new File([new Uint8Array([2])], "otra.png", { type: "image/png" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);

    fireEvent.click(screen.getByRole("button", { name: "Empezar de nuevo" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "reset" });
  });

  it("shows stages, the slow warning and the simulated label while processing", () => {
    const { dispatch } = renderPanel({
      status: "processing",
      image,
      stage: "removing",
      longRunning: true,
    });

    expect(
      screen.getByRole("heading", { name: "Quitando el fondo (simulado)" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/máscara\s+simulada/)).toBeInTheDocument();
    expect(screen.getByText(/Está tardando un poco más/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar y conservar la imagen" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "processing_cancelled" });
  });

  it("offers edit, compare and download from a simulated result", () => {
    const { dispatch } = renderPanel(states.result as WorkspaceState);
    expect(screen.getByRole("heading", { name: "Resultado simulado" })).toBeInTheDocument();
    expect(screen.getByText(/Orientación EXIF corregida/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Comparar antes / después" }));
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));

    expect(dispatch).toHaveBeenNthCalledWith(1, { type: "edit" });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: "compare" });
    expect(dispatch).toHaveBeenNthCalledWith(3, { type: "open_export" });
  });

  it("switches background tabs with keyboard and applies color, gradient and library", () => {
    const { dispatch, notify } = renderPanel(states.editing as WorkspaceState);
    expect(
      screen.getByRole("heading", { name: "Editando el fondo (simulado)" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sin fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "color", value: "#c6f24e" },
    });

    const hex = screen.getByLabelText("Color personalizado");
    fireEvent.change(hex, { target: { value: "#12345" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Usa un hex de 6 dígitos");
    fireEvent.change(hex, { target: { value: "#123456" } });
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "color", value: "#c6f24e" },
    });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_background",
      background: { kind: "color", value: "#123456" },
    });
    expect(notify).toHaveBeenCalled();

    const colorTab = screen.getByRole("tab", { name: "Color" });
    colorTab.focus();
    fireEvent.keyDown(colorTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Degradado" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Degradado" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Atardecer" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: {
        kind: "gradient",
        stops: [
          { color: "#f5b7a1", position: 0 },
          { color: "#c6f24e", position: 100 },
        ],
        angle: 135,
      },
    });

    fireEvent.keyDown(screen.getByRole("tab", { name: "Degradado" }), { key: "End" });
    expect(screen.getByRole("tab", { name: "Subir" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Subir" }), { key: "Home" });
    expect(screen.getByRole("tab", { name: "Color" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Fondos" }));
    const libraryGroup = screen.getByRole("group", { name: "Fondos curados" });
    fireEvent.click(within(libraryGroup).getByRole("button", { name: /Papel/ }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "library", id: "paper", fit: "cover" },
    });
    expect(within(libraryGroup).getAllByText(/CC0/).length).toBeGreaterThan(0);
  });

  it("edits gradient stops, angle and background fit", async () => {
    const gradientBackground: Background = {
      kind: "gradient",
      stops: [
        { color: "#111111", position: 0 },
        { color: "#eeeeee", position: 100 },
      ],
      angle: 90,
    };
    const { dispatch } = renderPanel({
      status: "editing",
      image,
      ...createHistoryFields(gradientBackground),
    });
    fireEvent.click(screen.getByRole("button", { name: "Añadir stop" }));
    const added = dispatch.mock.calls.at(-1)?.[0];
    expect(added.type).toBe("set_background");
    expect(added.background.kind).toBe("gradient");
    expect(added.background.stops).toHaveLength(3);

    fireEvent.change(screen.getByLabelText("Ángulo del degradado"), {
      target: { value: "180" },
    });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_background",
      background: expect.objectContaining({ kind: "gradient", angle: 180 }),
    });
    fireEvent.change(screen.getByLabelText("Posición del stop 1"), {
      target: { value: "10" },
    });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_background",
      background: expect.objectContaining({
        stops: expect.arrayContaining([{ color: "#111111", position: 10 }]),
      }),
    });

    fireEvent.click(screen.getByRole("tab", { name: "Fondos" }));
    fireEvent.click(screen.getByRole("button", { name: "Encajar" }));
    fireEvent.click(
      within(screen.getByRole("group", { name: "Fondos curados" })).getByRole("button", {
        name: /Papel/,
      }),
    );
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_background",
      background: { kind: "library", id: "paper", fit: "contain" },
    });
  });

  it("removes the middle stop from a three-stop gradient and adjusts angle", () => {
    const gradientBackground: Background = {
      kind: "gradient",
      stops: [
        { color: "#000000", position: 0 },
        { color: "#888888", position: 50 },
        { color: "#ffffff", position: 100 },
      ],
      angle: 0,
    };
    const { dispatch } = renderPanel({
      status: "editing",
      image,
      ...createHistoryFields(gradientBackground),
    });
    fireEvent.click(screen.getByRole("button", { name: "Quitar stop central" }));
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_background",
      background: {
        kind: "gradient",
        stops: [
          { color: "#000000", position: 0 },
          { color: "#ffffff", position: 100 },
        ],
        angle: 0,
      },
    });
    fireEvent.change(screen.getByLabelText("Color del stop 1"), {
      target: { value: "#ff0000" },
    });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_background",
      background: expect.objectContaining({
        stops: expect.arrayContaining([{ color: "#ff0000", position: 0 }]),
      }),
    });
  });

  it("validates and previews own background uploads without sending to the server", async () => {
    const { onUploadBackground, dispatch } = renderPanel(
      states.editing as WorkspaceState,
      defaultAppConfig,
      null,
      {
        uploadedBackgrounds: {
          bg_1: { url: "blob:bg-1", name: "fondo.png", width: 120, height: 80 },
        },
      },
    );
    fireEvent.click(screen.getByRole("tab", { name: "Subir" }));
    const input = screen.getByLabelText("Subir una imagen de fondo");

    const svg = new File([svgBytes() as BlobPart], "icono.svg", { type: "image/svg+xml" });
    fireEvent.change(input, { target: { files: [svg] } });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Los SVG"));
    expect(onUploadBackground).not.toHaveBeenCalled();

    const png = new File([pngBytes(120, 80) as BlobPart], "fondo.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [png] } });
    await waitFor(() => expect(onUploadBackground).toHaveBeenCalledTimes(1));
    expect(onUploadBackground).toHaveBeenCalledWith(
      expect.objectContaining({ name: "fondo.png", width: 120, height: 80, fit: "cover" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Encajar" }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("changes fit for an active uploaded background and shows its preview", () => {
    const background: Background = {
      kind: "upload",
      id: "bg_9",
      name: "mio.png",
      fit: "cover",
    };
    const { dispatch } = renderPanel(
      { status: "editing", image, ...createHistoryFields(background) },
      defaultAppConfig,
      null,
      {
        uploadedBackgrounds: {
          bg_9: { url: "blob:mio", name: "mio.png", width: 640, height: 480 },
        },
      },
    );
    expect(screen.getByAltText("Fondo propio mio.png")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Subir" }));
    fireEvent.click(screen.getByRole("button", { name: "Encajar" }));
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_background",
      background: { kind: "upload", id: "bg_9", name: "mio.png", fit: "contain" },
    });
  });

  it("adjusts subject transform with sliders, buttons and flip", () => {
    const { dispatch } = renderPanel(states.editing as WorkspaceState);
    fireEvent.change(screen.getByLabelText("Escala"), { target: { value: "150" } });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_transform",
      transform: { scale: 1.5, x: 0, y: 0, rotation: 0, flipX: false },
    });
    fireEvent.change(screen.getByLabelText("Horizontal"), { target: { value: "20" } });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_transform",
      transform: { scale: 1, x: 0.2, y: 0, rotation: 0, flipX: false },
    });
    fireEvent.change(screen.getByLabelText("Vertical"), { target: { value: "-20" } });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_transform",
      transform: { scale: 1, x: 0, y: -0.2, rotation: 0, flipX: false },
    });
    fireEvent.change(screen.getByLabelText("Rotación"), { target: { value: "45" } });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_transform",
      transform: { scale: 1, x: 0, y: 0, rotation: 45, flipX: false },
    });
    fireEvent.click(screen.getByRole("button", { name: "Voltear horizontal" }));
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_transform",
      transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: true },
    });
    fireEvent.click(screen.getByRole("button", { name: "Centrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cubrir lienzo" }));
    fireEvent.click(screen.getByRole("button", { name: "Restablecer" }));
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "set_transform",
      transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: false },
    });
  });

  it("enables undo/redo only when history allows it", () => {
    const first: CompositionDoc = {
      background: { kind: "color", value: "#c6f24e" },
      transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: false },
    };
    const second: CompositionDoc = {
      background: { kind: "color", value: "#141b23" },
      transform: { scale: 1.5, x: 0, y: 0, rotation: 0, flipX: false },
    };
    const firstRender = renderPanel(
      editingStateWithHistory(second, [initialComposition(), first], [first]),
    );
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    fireEvent.click(screen.getByRole("button", { name: "Rehacer" }));
    expect(firstRender.dispatch).toHaveBeenCalledWith({ type: "undo" });
    expect(firstRender.dispatch).toHaveBeenCalledWith({ type: "redo" });
    firstRender.unmount();

    renderPanel(states.editing as WorkspaceState);
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Rehacer" })).toBeDisabled();
  });

  it("hides the AI tab behind its feature flag and shows it when enabled", () => {
    const first = renderPanel(states.editing as WorkspaceState);
    expect(screen.queryByRole("tab", { name: /IA/ })).not.toBeInTheDocument();
    expect(screen.getByText(/aiBackgrounds/)).toBeInTheDocument();
    first.unmount();

    const config: AppConfig = {
      ...defaultAppConfig,
      features: { ...defaultAppConfig.features, aiBackgrounds: true },
    };
    const { dispatch } = renderPanel(states.editing as WorkspaceState, config);
    fireEvent.click(screen.getByRole("tab", { name: /IA/ }));
    expect(screen.getByText("Privacidad y uso")).toBeInTheDocument();
    expect(screen.getByLabelText("Prompt")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar fondo" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Estudio cálido" }));
    expect(screen.getByLabelText("Prompt")).toHaveValue(
      "Estudio minimalista con luz cálida y sombras suaves",
    );
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("shows AI active state in compact disclosure when disabled is irrelevant", () => {
    const config: AppConfig = {
      ...defaultAppConfig,
      features: { ...defaultAppConfig.features, aiBackgrounds: true },
    };
    renderPanel(states.editing as WorkspaceState, config);
    expect(screen.getByRole("tab", { name: /IA/ })).toBeInTheDocument();
    expect(screen.queryByText(/aiBackgrounds/)).not.toBeInTheDocument();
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
    expect(screen.getByRole("heading", { name: "Antes / Después (simulado)" })).toBeInTheDocument();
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

  it("shows mapped copy and technical details for every processing error code", () => {
    const cases = [
      {
        code: "processing_failed",
        title: "Hubo un problema temporal.",
        technical: "Error temporal del servicio.",
      },
      {
        code: "timeout",
        title: "El recorte tardó demasiado.",
        technical: "Tiempo de espera agotado.",
      },
      {
        code: "server_error",
        title: "El servicio no está disponible.",
        technical: "Error del servidor.",
      },
      {
        code: "network",
        title: "No pudimos conectar.",
        technical: "Fallo de red.",
      },
    ] as const;

    for (const entry of cases) {
      const { dispatch, unmount } = renderPanel({
        status: "error",
        image,
        error: { code: entry.code, requestId: `req_${entry.code}` },
      });
      expect(screen.getByRole("heading", { name: "El recorte no terminó" })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(entry.title);
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Tu archivo sigue en memoria y (no tienes que volver a subirlo|puedes reintentar sin volver a subirlo)/,
      );
      expect(
        screen.getByText(
          (_, element) =>
            element?.tagName === "P" &&
            element.textContent?.includes(entry.technical) === true &&
            element.textContent.includes(`Código: ${entry.code}.`) &&
            element.textContent.includes(`Referencia: req_${entry.code}`),
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(dispatch).toHaveBeenCalledWith({ type: "retry" });
      unmount();
    }
  });

  it("disables retry while the rate limit is active", () => {
    renderPanel({
      status: "rateLimited",
      image,
      retryAt: Date.now() + 20_000,
    });
    expect(screen.getByText(/Se alcanzó el límite temporal de recortes/)).toBeInTheDocument();
    expect(screen.queryByText(/Has hecho varios recortes/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reintentar en 00:(19|20)/ })).toBeDisabled();
  });

  it("enables retry when the countdown is over", () => {
    const { dispatch } = renderPanel({
      status: "rateLimited",
      image,
      retryAt: Date.now() - 1_000,
    });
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

  it("uses the provided export callbacks and shows last export metadata", () => {
    const dispatch = vi.fn();
    const onOpenExport = vi.fn();
    const onCancelExport = vi.fn();
    const lastExport: ExportResult = {
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
      filename: "cutly-20261226-150405-abc123.jpg",
      format: "jpg",
      mime: "image/jpeg",
      width: 1536,
      height: 1920,
      requestedWidth: 2048,
      requestedHeight: 2560,
      reduced: true,
      quality: 90,
      bytes: 1234,
    };
    const { rerender } = render(
      <WorkspacePanel
        state={states.exported as WorkspaceState}
        config={defaultAppConfig}
        dispatch={dispatch}
        notify={vi.fn()}
        onFile={vi.fn()}
        onOpenExport={onOpenExport}
        onCancelExport={onCancelExport}
        lastExport={lastExport}
      />,
    );

    expect(screen.getByText("cutly-20261226-150405-abc123.jpg")).toBeInTheDocument();
    expect(screen.getByText(/1536 × 1920 px · 1 KB · JPG/)).toBeInTheDocument();
    expect(
      screen.getByText(/Se redujo el tamaño a 1536 × 1920 px por los límites del navegador\./),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descargar otra vez" }));
    expect(onOpenExport).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalledWith({ type: "open_export" });

    rerender(
      <WorkspacePanel
        state={states.exporting as WorkspaceState}
        config={defaultAppConfig}
        dispatch={dispatch}
        notify={vi.fn()}
        onFile={vi.fn()}
        onOpenExport={onOpenExport}
        onCancelExport={onCancelExport}
        lastExport={lastExport}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancelExport).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalledWith({ type: "export_cancelled" });
  });
});

function createHistoryFields(background: Background) {
  const doc: CompositionDoc = {
    background,
    transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: false },
  };
  return {
    background,
    transform: doc.transform,
    history: createHistory(doc),
    dirty: false,
  };
}

describe("WorkspaceStage", () => {
  it("prompts for an image when idle", () => {
    render(<WorkspaceStage />);
    expect(screen.getByText("Aún no hay imagen")).toBeInTheDocument();
    expect(
      screen.getAllByText("Elige, arrastra o pega una imagen para ver la composición aquí.").length,
    ).toBeGreaterThan(0);
  });

  it("renders the real preview in the ready state", () => {
    render(<WorkspaceStage image={image} label="retrato de ejemplo" />);
    expect(
      screen.getByRole("img", { name: "Vista previa de retrato-estudio.png" }),
    ).toHaveAttribute("src", image.previewUrl);
    expect(screen.getByText("retrato de ejemplo")).toBeInTheDocument();
  });

  it("renders the composition canvas with description, badge and zoom", () => {
    render(
      <WorkspaceStage
        image={image}
        background={{ kind: "color", value: "#c6f24e" }}
        transform={{ scale: 1.2, x: 0.1, y: -0.1, rotation: 10, flipX: true }}
      />,
    );
    expect(
      screen.getByRole("img", { name: /Composición de retrato-estudio.png: fondo Color #C6F24E/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Color #C6F24E/).length).toBeGreaterThan(0);
    const zoom = screen.getByRole("slider", { name: "Zoom de la vista previa" });
    fireEvent.change(zoom, { target: { value: "130" } });
    expect(screen.getByText("130%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aumentar zoom" }));
    expect(screen.getByText("140%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reducir zoom" }));
    expect(screen.getByText("130%")).toBeInTheDocument();
  });

  it("offers a detailed textual alternative for the composition canvas", () => {
    render(
      <WorkspaceStage
        image={image}
        background={{ kind: "color", value: "#c6f24e" }}
        transform={{ scale: 1.5, x: 0.1, y: -0.2, rotation: 30, flipX: true }}
        simulated
      />,
    );
    const canvas = screen.getByRole("img", { name: /Composición de retrato-estudio.png/ });
    expect(canvas).toHaveAccessibleDescription(
      /El recorte del sujeto es una máscara simulada.*escala 150 %.*posición horizontal 10 %.*posición vertical -20 %.*rotación 30°, volteado horizontalmente/,
    );
    expect(canvas).toHaveTextContent(/Vista previa de la composición en canvas/);
  });

  it("renders the comparison slider, labels and simulated badge", () => {
    render(
      <WorkspaceStage
        image={image}
        background={{ kind: "color", value: "#c6f24e" }}
        comparing
        simulated
      />,
    );
    const slider = screen.getByRole("slider", { name: "Posición del tirador" });
    expect(slider).toHaveFocus();
    expect(slider).toHaveAttribute("aria-valuetext", "50 %");
    const helpId = slider.getAttribute("aria-describedby");
    expect(helpId).toBeTruthy();
    expect(document.getElementById(helpId ?? "")).toHaveTextContent(
      "Usa las flechas izquierda y derecha para mover el tirador; Inicio y Fin lo llevan a los extremos.",
    );
    const output = document.querySelector('output[for="compare-range"]');
    expect(output).toHaveTextContent("50 %");

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider).toHaveValue("51");
    expect(slider).toHaveAttribute("aria-valuetext", "51 %");
    expect(output).toHaveTextContent("51 %");
    fireEvent.keyDown(slider, { key: "PageUp" });
    expect(slider).toHaveValue("61");
    fireEvent.keyDown(slider, { key: "PageDown" });
    expect(slider).toHaveValue("51");
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider).toHaveValue("50");

    fireEvent.change(slider, { target: { value: "80" } });
    expect(slider).toHaveValue("80");
    expect(slider).toHaveAttribute("aria-valuetext", "80 %");
    expect(output).toHaveTextContent("80 %");
    fireEvent.keyDown(slider, { key: "Home" });
    expect(slider).toHaveValue("0");
    expect(slider).toHaveAttribute("aria-valuetext", "0 %");
    fireEvent.keyDown(slider, { key: "End" });
    expect(slider).toHaveValue("100");
    expect(slider).toHaveAttribute("aria-valuetext", "100 %");
    expect(output).toHaveTextContent("100 %");
    expect(screen.getByText("Antes")).toBeInTheDocument();
    expect(screen.getByText("Después (simulado)")).toBeInTheDocument();
    expect(screen.getByText("Recorte simulado")).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Antes: imagen original retrato-estudio.png" }),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Imagen original: retrato-estudio.png")).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Después: composición con recorte simulado" }),
    ).toBeInTheDocument();
  });

  it("toggles the local transparency view without altering the composition", () => {
    const { rerender } = render(
      <WorkspaceStage image={image} background={{ kind: "color", value: "#c6f24e" }} />,
    );
    const toggle = screen.getByRole("button", { name: "Ver transparencia" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Ver fondo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const canvas = screen.getByRole("img", {
      name: /Vista de transparencia de retrato-estudio.png/,
    });
    expect(canvas).toHaveAccessibleName(
      /Vista de transparencia de retrato-estudio\.png: recorte sobre fondo transparente/,
    );
    expect(canvas).toHaveAccessibleDescription(
      /Vista de transparencia del recorte de retrato-estudio\.png.*El fondo se oculta solo en esta vista; la composición no cambia\./,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver fondo" }));
    expect(screen.getByRole("button", { name: "Ver transparencia" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(
      screen.getByRole("img", { name: /Composición de retrato-estudio.png/ }),
    ).toBeInTheDocument();

    // Cambiar a un fondo transparente o cambiar de imagen reinicia la vista local.
    fireEvent.click(screen.getByRole("button", { name: "Ver transparencia" }));
    rerender(<WorkspaceStage image={image} background={{ kind: "transparent" }} />);
    expect(
      screen.queryByRole("button", { name: /Ver (transparencia|fondo)/ }),
    ).not.toBeInTheDocument();

    rerender(<WorkspaceStage image={image} background={{ kind: "color", value: "#141b23" }} />);
    expect(screen.getByRole("button", { name: "Ver transparencia" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver transparencia" }));
    const otherImage = makeSourceImage({ name: "otra.png", width: 800, height: 600 });
    rerender(
      <WorkspaceStage image={otherImage} background={{ kind: "color", value: "#141b23" }} />,
    );
    expect(screen.getByRole("button", { name: "Ver transparencia" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("img", { name: /Composición de otra.png/ })).toBeInTheDocument();
  });

  it("shows dimensions and format in the caption and formats countdowns", () => {
    render(<WorkspaceStage image={image} />);
    expect(screen.getByText(/retrato-estudio.png · 2048 × 2560 px · PNG/)).toBeInTheDocument();
    expect(formatClock(119)).toBe("01:59");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-5)).toBe("00:00");
  });
});
