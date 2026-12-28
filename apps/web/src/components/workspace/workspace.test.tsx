import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/workspace";
import type { CompositionExportRequest, ExportResult } from "@/lib/export";
import { ExportError, resolveExportDimensions } from "@/lib/export";
import { activeImageAssetCount, releaseAllImageAssets } from "@/lib/image/assets";
import { clearPendingUpload, stashPendingUpload } from "@/lib/image/pending-upload";
import { workspaceStore } from "@/lib/state/store";
import { makeSourceImage, pngBytes, svgBytes } from "@/test-support/images";

const { prepareImageFile, requestAiBackground, aiBackgroundObjectUrl, appConfigState } = vi.hoisted(
  () => ({
    prepareImageFile: vi.fn(),
    requestAiBackground: vi.fn(),
    aiBackgroundObjectUrl: vi.fn(),
    appConfigState: { aiBackgrounds: false },
  }),
);

const { runCompositionExport, triggerDownload } = vi.hoisted(() => ({
  runCompositionExport: vi.fn(),
  triggerDownload: vi.fn(),
}));

vi.mock("@/lib/image/pipeline", () => ({ prepareImageFile }));

vi.mock("@/lib/ai/backgrounds-api", () => ({
  requestAiBackground,
  aiBackgroundObjectUrl,
}));

vi.mock("@/lib/export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/export")>();
  return { ...actual, runCompositionExport, triggerDownload };
});

vi.mock("@/hooks/use-app-config", async () => {
  const { defaultAppConfig } = await import("@/lib/config/schema");
  return {
    useAppConfig: () => ({
      config: {
        ...defaultAppConfig,
        features: { ...defaultAppConfig.features, aiBackgrounds: appConfigState.aiBackgrounds },
      },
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

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function file(name = "retrato.png") {
  return new File([new Uint8Array([1, 2, 3])], name, { type: "image/png" });
}

async function pickFile(picked = file()) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [picked] } });
  await flush();
}

function finishProcessing() {
  // Cada etapa se programa desde un efecto; hay que dejar correr React entre
  // temporizadores para que el siguiente se registre.
  for (let step = 0; step < 5; step += 1) {
    advance(650);
  }
  advance(600);
}

function exportResultFor(
  request: CompositionExportRequest,
  overrides: Partial<ExportResult> = {},
): ExportResult {
  const dimensions = resolveExportDimensions(request.image, request.size, request.maxEdge);
  const mime =
    request.format === "jpg"
      ? "image/jpeg"
      : request.format === "webp"
        ? "image/webp"
        : "image/png";
  const extension = request.format === "jpg" ? "jpg" : request.format;
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: mime });
  return {
    blob,
    filename: `cutly-20261226-150405-abc123.${extension}`,
    format: request.format,
    mime,
    width: dimensions.width,
    height: dimensions.height,
    requestedWidth: dimensions.width,
    requestedHeight: dimensions.height,
    reduced: false,
    quality: request.format === "png" ? null : (request.quality ?? 90),
    bytes: blob.size,
    ...overrides,
  };
}

function defaultExportImplementation() {
  return (request: CompositionExportRequest): Promise<ExportResult> => {
    request.onProgress?.(10);
    request.onProgress?.(55);
    request.onProgress?.(90);
    request.onProgress?.(100);
    return Promise.resolve(exportResultFor(request));
  };
}

async function finishExport() {
  for (let step = 0; step < 5; step += 1) {
    await flush();
  }
}

async function goToResult() {
  await pickFile();
  fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
  finishProcessing();
}

beforeEach(() => {
  runCompositionExport.mockReset();
  runCompositionExport.mockImplementation(defaultExportImplementation());
  triggerDownload.mockReset();
});

describe("Workspace", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    workspaceStore.reset();
    releaseAllImageAssets();
    clearPendingUpload();
    prepareImageFile.mockReset();
    prepareImageFile.mockImplementation(async (picked: File) => ({
      ok: true,
      image: makeSourceImage({
        name: picked.name,
        bytes: picked.size,
        type: "image/png",
        previewUrl: `blob:${picked.name}-${Math.random()}`,
      }),
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    releaseAllImageAssets();
    clearPendingUpload();
  });

  it("completes the full flow from a real file picker to export", async () => {
    render(<Workspace />);

    expect(screen.getByText("Lista para cargar")).toBeInTheDocument();
    await pickFile();
    expect(screen.getByRole("heading", { name: "Tu imagen está lista" })).toBeInTheDocument();
    expect(activeImageAssetCount()).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    expect(
      screen.getByRole("heading", { name: "Quitando el fondo (simulado)" }),
    ).toBeInTheDocument();
    finishProcessing();
    expect(screen.getByRole("heading", { name: "Resultado simulado" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    expect(
      screen.getByRole("heading", { name: "Editando el fondo (simulado)" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));
    expect(screen.getByText(/Fondo aplicado/)).toBeInTheDocument();

    const panel = screen.getByRole("complementary", { name: "Panel del editor" });
    fireEvent.click(within(panel).getByRole("button", { name: "Nueva imagen" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("¿Salir sin descargar?");
    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(
      screen.getByRole("heading", { name: "Editando el fondo (simulado)" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    const exportDialog = screen.getByRole("dialog", { name: "Descargar imagen" });
    expect(exportDialog).toBeInTheDocument();
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");

    fireEvent.click(within(exportDialog).getByRole("button", { name: "Descargar" }));
    await finishExport();
    expect(screen.getByRole("heading", { name: "Descargado" })).toBeInTheDocument();
    expect(workspaceStore.getSnapshot().state.status).toBe("exported");
    expect(runCompositionExport).toHaveBeenCalledTimes(1);
    expect(runCompositionExport.mock.calls[0]?.[0]).toMatchObject({
      format: "png",
      size: "original",
      background: { kind: "color", value: "#c6f24e" },
    });
    expect(triggerDownload).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Crear otra imagen" }));
    expect(screen.getByText("Lista para cargar")).toBeInTheDocument();
    expect(activeImageAssetCount()).toBe(0);
  });

  it("reports invalid and oversized files without registering assets", async () => {
    prepareImageFile.mockResolvedValueOnce({ ok: false, reason: "format" });
    render(<Workspace />);

    await pickFile(file("archivo.pdf"));
    expect(screen.getByRole("heading", { name: "Elige otra imagen" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Este archivo no es una imagen compatible.",
    );
    expect(activeImageAssetCount()).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Elegir otra" }));
    prepareImageFile.mockResolvedValueOnce({ ok: false, reason: "size" });
    await pickFile(file("enorme.png"));
    expect(screen.getByRole("alert")).toHaveTextContent("La imagen supera los 15 MB.");
  });

  it("recovers from a forced processing error", async () => {
    render(<Workspace />);
    await pickFile();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));

    fireEvent.click(screen.getByRole("button", { name: "Forzar error" }));
    expect(screen.getByRole("heading", { name: "El recorte no terminó" })).toBeInTheDocument();
    expect(screen.getByText("req_demo_8f2c")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    finishProcessing();
    expect(screen.getByRole("heading", { name: "Resultado simulado" })).toBeInTheDocument();
  });

  it("shows a rate limit with countdown and an exit", async () => {
    render(<Workspace />);
    await pickFile();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));

    fireEvent.click(screen.getByRole("button", { name: "Forzar límite (20 s)" }));
    expect(screen.getByRole("heading", { name: "Espera un momento" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reintentar en 00:20/ })).toBeDisabled();

    advance(1_000);
    expect(screen.getByRole("button", { name: /Reintentar en 00:19/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Cambiar imagen" }));
    expect(screen.getByText("Lista para cargar")).toBeInTheDocument();
    expect(activeImageAssetCount()).toBe(0);
  });

  it("re-enables retry after the rate limit countdown and completes", async () => {
    render(<Workspace />);
    await pickFile();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Forzar límite (20 s)" }));

    const blocked = screen.getByRole("button", { name: /Reintentar en 00:20/ });
    expect(blocked).toBeDisabled();
    advance(20_000);
    expect(screen.getByText("Ya puedes reintentar.")).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Reintentar" });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    expect(
      screen.getByRole("heading", { name: "Quitando el fondo (simulado)" }),
    ).toBeInTheDocument();
    finishProcessing();
    expect(screen.getByRole("heading", { name: "Resultado simulado" })).toBeInTheDocument();
  });

  it("simulates and recovers from an offline state", async () => {
    render(<Workspace />);
    await goToResult();

    fireEvent.click(screen.getByRole("button", { name: "Simular sin conexión" }));
    expect(screen.getByText("Sigues dentro")).toBeInTheDocument();
    expect(screen.getAllByText(/Sin conexión/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar conexión" }));
    expect(screen.getByRole("heading", { name: "Resultado simulado" })).toBeInTheDocument();
  });

  it("compares before and after without losing the composition", async () => {
    render(<Workspace />);
    await goToResult();

    fireEvent.click(screen.getByRole("button", { name: "Comparar antes / después" }));
    expect(screen.getByRole("heading", { name: "Antes / Después (simulado)" })).toBeInTheDocument();

    const range = screen.getByRole("slider", { name: "Posición del tirador" });
    fireEvent.change(range, { target: { value: "35" } });
    expect(range).toHaveValue("35");
    expect(range).toHaveAttribute("aria-valuetext", "35 %");

    fireEvent.click(screen.getByRole("button", { name: "Volver al editor" }));
    expect(
      screen.getByRole("heading", { name: "Editando el fondo (simulado)" }),
    ).toBeInTheDocument();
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

  it("cancels processing without losing the image", async () => {
    render(<Workspace />);
    await pickFile();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar y conservar la imagen" }));

    expect(screen.getByRole("heading", { name: "Tu imagen está lista" })).toBeInTheDocument();
    expect(screen.getByText(/Procesamiento cancelado/)).toBeInTheDocument();
    expect(activeImageAssetCount()).toBe(1);
    advance(4_000);
    expect(screen.queryByText(/Procesamiento cancelado/)).not.toBeInTheDocument();
  });

  it("cancels validation and ignores a late result", async () => {
    let resolvePrepare: ((value: unknown) => void) | undefined;
    prepareImageFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePrepare = resolve;
        }),
    );

    render(<Workspace />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file()] } });
    expect(screen.getByRole("heading", { name: "Validando el archivo" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("Lista para cargar")).toBeInTheDocument();

    await act(async () => {
      resolvePrepare?.({
        ok: true,
        image: makeSourceImage({ previewUrl: "blob:late" }),
      });
      await Promise.resolve();
    });

    expect(screen.getByText("Lista para cargar")).toBeInTheDocument();
    expect(activeImageAssetCount()).toBe(0);
  });

  it("replaces an image and keeps exactly one live asset", async () => {
    render(<Workspace />);
    await pickFile(file("primera.png"));
    expect(screen.getByText("primera.png")).toBeInTheDocument();

    await pickFile(file("segunda.png"));
    expect(screen.getByText("segunda.png")).toBeInTheDocument();
    expect(screen.queryByText("primera.png")).not.toBeInTheDocument();
    expect(activeImageAssetCount()).toBe(1);
  });

  it("accepts a paste event with an image file", async () => {
    render(<Workspace />);
    fireEvent.paste(window, {
      clipboardData: { files: [file("pegada.png")] },
    });
    await flush();

    expect(screen.getByText("pegada.png")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tu imagen está lista" })).toBeInTheDocument();
  });

  it("consumes a pending upload from the landing page once", async () => {
    stashPendingUpload(file("desde-landing.png"));
    render(<Workspace />);
    advance(0);
    await flush();

    expect(screen.getByText("desde-landing.png")).toBeInTheDocument();
    expect(activeImageAssetCount()).toBe(1);

    // El archivo pendiente se consume una sola vez, aunque el componente vuelva
    // a montarse dentro de la misma sesión.
    advance(0);
    await flush();
    expect(activeImageAssetCount()).toBe(1);
  });

  it("does not leak assets across 20 load/reset cycles", async () => {
    render(<Workspace />);

    for (let cycle = 0; cycle < 20; cycle += 1) {
      await pickFile(file(`ciclo-${cycle}.png`));
      expect(screen.getByRole("heading", { name: "Tu imagen está lista" })).toBeInTheDocument();
      expect(activeImageAssetCount()).toBe(1);

      fireEvent.click(screen.getByRole("button", { name: "Empezar de nuevo" }));
      expect(screen.getByText("Lista para cargar")).toBeInTheDocument();
      expect(activeImageAssetCount()).toBe(0);
    }
  });

  it("supports undo/redo, reset, compare/escape and export shortcuts", async () => {
    render(<Workspace />);
    await goToResult();
    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));

    fireEvent.click(screen.getByRole("button", { name: "Lima" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "editing",
      background: { kind: "color", value: "#c6f24e" },
    });

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "editing",
      background: { kind: "transparent" },
    });

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true, shiftKey: true });
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      background: { kind: "color", value: "#c6f24e" },
    });

    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      background: { kind: "transparent" },
    });
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      background: { kind: "color", value: "#c6f24e" },
    });

    // Los atajos se ignoran mientras se escribe en un campo.
    const scale = screen.getByLabelText("Escala");
    fireEvent.change(scale, { target: { value: "150" } });
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      transform: { scale: 1.5 },
    });
    const hex = screen.getByLabelText("Color personalizado");
    fireEvent.keyDown(hex, { key: "z", ctrlKey: true });
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      transform: { scale: 1.5 },
    });

    fireEvent.keyDown(document.body, { key: "r", altKey: true });
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      transform: { scale: 1, x: 0, y: 0, rotation: 0, flipX: false },
    });

    fireEvent.click(screen.getByRole("button", { name: "Comparar antes / después" }));
    expect(workspaceStore.getSnapshot().state.status).toBe("comparing");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");

    // Escape sin comparación ni sheet no cambia el estado.
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");

    fireEvent.keyDown(document.body, { key: "e", ctrlKey: true });
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
    expect(screen.getByRole("dialog", { name: "Descargar imagen" })).toBeInTheDocument();

    // Con el diálogo abierto, los atajos del editor no actúan.
    fireEvent.keyDown(document.body, { key: "e", ctrlKey: true });
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");

    fireEvent.keyDown(document.body, { key: "e", ctrlKey: true });
    const shortcutDialog = screen.getByRole("dialog", { name: "Descargar imagen" });
    fireEvent.click(within(shortcutDialog).getByRole("button", { name: "Descargar" }));
    expect(workspaceStore.getSnapshot().state.status).toBe("exporting");
    await finishExport();
    expect(workspaceStore.getSnapshot().state.status).toBe("exported");

    // Desde «exported» el atajo vuelve a abrir el diálogo sin exportar todavía.
    fireEvent.keyDown(document.body, { key: "e", metaKey: true });
    expect(workspaceStore.getSnapshot().state.status).toBe("exported");
    expect(screen.getByRole("dialog", { name: "Descargar imagen" })).toBeInTheDocument();
  });

  it("uses a modal bottom sheet with trapped focus on mobile", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;

    try {
      render(<Workspace />);
      await goToResult();
      fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));

      const dialog = screen.getByRole("dialog", { name: "Editar fondo" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(screen.getByRole("button", { name: "Cerrar panel de edición" })).toBeVisible();
      expect(screen.getByRole("tab", { name: "Color" })).toHaveFocus();

      // El foco no se escapa del sheet al tabular en los extremos.
      const close = screen.getByRole("button", { name: "Cerrar panel de edición" });
      close.focus();
      fireEvent.keyDown(document, { key: "Tab" });
      expect(dialog.contains(document.activeElement)).toBe(true);

      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog", { name: "Editar fondo" })).not.toBeInTheDocument();
      const sheet = document.getElementById("editor-sheet");
      expect(sheet).toHaveAttribute("inert");

      const fondo = screen.getByRole("button", { name: "Fondo" });
      fondo.focus();
      fireEvent.click(fondo);
      expect(screen.getByRole("dialog", { name: "Editar fondo" })).toBeInTheDocument();
      const backdrop = document.querySelector("[data-sheet-backdrop]") as HTMLElement;
      fireEvent.click(backdrop);
      expect(screen.queryByRole("dialog", { name: "Editar fondo" })).not.toBeInTheDocument();
      expect(fondo).toHaveFocus();

      const nav = screen.getByRole("navigation", { name: "Acciones del editor" });
      fireEvent.click(within(nav).getByRole("button", { name: "Comparar" }));
      expect(workspaceStore.getSnapshot().state.status).toBe("comparing");
      expect(within(nav).getByRole("button", { name: "Editor" })).toBeInTheDocument();
      fireEvent.click(within(nav).getByRole("button", { name: "Editor" }));
      expect(workspaceStore.getSnapshot().state.status).toBe("editing");

      fireEvent.click(within(nav).getByRole("button", { name: "Comparar" }));
      fireEvent.click(within(nav).getByRole("button", { name: "Editor" }));
      // Abrir el sheet desde resultado también entra en edición.
      act(() => {
        workspaceStore.dispatch({ type: "request_new_image" });
      });
      expect(screen.queryByRole("dialog", { name: "Editar fondo" })).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("closes the mobile sheet when leaving composition and opens editor from result", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      render(<Workspace />);
      await goToResult();
      const nav = screen.getByRole("navigation", { name: "Acciones del editor" });
      fireEvent.click(within(nav).getByRole("button", { name: "Fondo" }));
      expect(workspaceStore.getSnapshot().state.status).toBe("editing");
      expect(screen.getByRole("dialog", { name: "Editar fondo" })).toBeInTheDocument();

      // Volver a resultado limpia el sheet al salir de la composición; en móvil
      // la barra sigue disponible para reabrir el panel en estados sin composición.
      act(() => {
        workspaceStore.dispatch({ type: "reset" });
      });
      expect(screen.queryByRole("dialog", { name: "Editar fondo" })).not.toBeInTheDocument();
      const idleNav = screen.getByRole("navigation", { name: "Acciones del editor" });
      fireEvent.click(within(idleNav).getByRole("button", { name: "Abrir editor" }));
      expect(screen.getByRole("dialog", { name: "Editar fondo" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Empieza con una imagen" })).toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("keeps editing and exporting while offline and confirms reconnection", async () => {
    render(<Workspace />);
    await goToResult();
    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));

    fireEvent.click(screen.getByRole("button", { name: "Simular sin conexión" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "offline",
      returnTo: { status: "editing", background: { kind: "color", value: "#c6f24e" } },
    });
    expect(screen.getByText("Sigues dentro")).toBeInTheDocument();

    // Editar y exportar sigue disponible sin conexión y conserva la composición.
    fireEvent.click(screen.getByRole("button", { name: "Tinta" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "offline",
      returnTo: { status: "editing", background: { kind: "color", value: "#141b23" } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    const dialog = screen.getByRole("dialog", { name: "Descargar imagen" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Descargar" }));
    await finishExport();
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "offline",
      returnTo: { status: "exported", dirty: false },
    });
    expect(triggerDownload).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar conexión" }));
    expect(workspaceStore.getSnapshot().state.status).toBe("exported");
    expect(screen.queryByText("Sigues dentro")).not.toBeInTheDocument();
    expect(
      screen.getByText("Conexión restablecida. El resultado sigue disponible."),
    ).toBeInTheDocument();
  });

  it("freezes processing stages while offline and resumes after reconnecting", async () => {
    render(<Workspace />);
    await pickFile();
    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "processing",
      stage: "checking",
    });

    fireEvent.click(screen.getByRole("button", { name: "Simular sin conexión" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "offline",
      returnTo: { status: "processing", stage: "checking" },
    });
    expect(
      screen.getByRole("heading", { name: "Quitando el fondo (simulado)" }),
    ).toBeInTheDocument();
    advance(10_000);
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "offline",
      returnTo: { status: "processing", stage: "checking", longRunning: false },
    });

    fireEvent.click(screen.getByRole("button", { name: "Reintentar conexión" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "processing",
      stage: "checking",
    });
    finishProcessing();
    expect(screen.getByRole("heading", { name: "Resultado simulado" })).toBeInTheDocument();
  });

  it("maps the demo timeout, 5xx and network shortcuts to actionable recovery", async () => {
    render(<Workspace />);
    expect(screen.getByRole("button", { name: "Forzar timeout" })).toBeDisabled();
    const region = document.getElementById("live-region");

    const cases = [
      {
        button: "Forzar timeout",
        code: "timeout",
        requestId: "req_demo_timeout",
        title: "El recorte tardó demasiado.",
      },
      {
        button: "Forzar error 5xx",
        code: "server_error",
        requestId: "req_demo_server",
        title: "El servicio no está disponible.",
      },
      {
        button: "Forzar fallo de red",
        code: "network",
        requestId: "req_demo_network",
        title: "No pudimos conectar.",
      },
    ] as const;

    for (const entry of cases) {
      await pickFile();
      fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
      fireEvent.click(screen.getByRole("button", { name: entry.button }));

      expect(screen.getByRole("heading", { name: "El recorte no terminó" })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(entry.title);
      expect(screen.getByText(entry.requestId)).toBeInTheDocument();
      expect(screen.getByText(entry.code)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Forzar timeout" })).toBeDisabled();
      expect(document.getElementById("live-region")).toBe(region);
      expect(region).toHaveTextContent(`El recorte no terminó. ${entry.title}`);

      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(
        screen.getByRole("heading", { name: "Quitando el fondo (simulado)" }),
      ).toBeInTheDocument();
      finishProcessing();
      expect(screen.getByRole("heading", { name: "Resultado simulado" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Reiniciar demo" }));
    }
  });

  it("refreshes the same live region through every stage without percentages", async () => {
    render(<Workspace />);
    const region = document.getElementById("live-region");
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveTextContent("Listo. Elige, arrastra o pega una imagen para empezar.");

    await pickFile();
    expect(document.getElementById("live-region")).toBe(region);
    expect(region).toHaveTextContent("Imagen validada y lista. Preview disponible.");

    fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
    expect(region).toHaveTextContent("Etapa 1 de 5: Comprobando imagen.");
    const stages = [
      "Etapa 2 de 5: Subiendo la copia.",
      "Etapa 3 de 5: Quitando el fondo.",
      "Etapa 4 de 5: Refinando bordes.",
      "Etapa 5 de 5: Listo.",
    ] as const;
    for (const expected of stages) {
      advance(650);
      expect(region).toHaveTextContent(expected);
      expect(region?.textContent ?? "").not.toContain("%");
    }
    advance(550);
    expect(region).toHaveTextContent("Resultado simulado. Puedes editar el fondo o descargar.");
    expect(region?.textContent ?? "").not.toContain("%");
    expect(document.getElementById("live-region")).toBe(region);
  });

  it("focuses the comparison slider and supports keyboard controls", async () => {
    render(<Workspace />);
    await goToResult();
    fireEvent.click(screen.getByRole("button", { name: "Comparar antes / después" }));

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
    expect(document.getElementById("live-region")).toHaveTextContent(
      "Comparando antes y después (simulado).",
    );

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider).toHaveValue("51");
    expect(slider).toHaveAttribute("aria-valuetext", "51 %");
    expect(output).toHaveTextContent("51 %");
    fireEvent.keyDown(slider, { key: "PageUp" });
    expect(slider).toHaveValue("61");
    fireEvent.keyDown(slider, { key: "PageDown" });
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider).toHaveValue("50");
    fireEvent.keyDown(slider, { key: "Home" });
    expect(slider).toHaveAttribute("aria-valuetext", "0 %");
    fireEvent.keyDown(slider, { key: "End" });
    expect(slider).toHaveAttribute("aria-valuetext", "100 %");

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(
      screen.getByRole("heading", { name: "Editando el fondo (simulado)" }),
    ).toBeInTheDocument();
  });

  it("toggles the local transparency view without changing the composition", async () => {
    render(<Workspace />);
    await goToResult();
    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));

    const toggle = screen.getByRole("button", { name: "Ver transparencia" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Ver fondo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("img", { name: /Vista de transparencia de retrato\.png/ }),
    ).toBeInTheDocument();
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "editing",
      background: { kind: "color", value: "#c6f24e" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Ver fondo" }));
    expect(
      screen.getByRole("img", { name: /Composición de retrato\.png: fondo Color #C6F24E/ }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sin fondo" }));
    expect(screen.queryByRole("button", { name: "Ver transparencia" })).not.toBeInTheDocument();
  });

  it("warns on unload only when there are unsaved changes, including offline", async () => {
    render(<Workspace />);
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);

    await goToResult();
    expect(unload()).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));
    expect(unload()).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Simular sin conexión" }));
    expect(unload()).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar conexión" }));
    expect(unload()).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Descargar imagen" })).getByRole("button", {
        name: "Descargar",
      }),
    );
    await finishExport();
    expect(workspaceStore.getSnapshot().state.status).toBe("exported");
    expect(unload()).toBe(false);
  });

  it("confirms export cancellation with a toast and keeps the composition", async () => {
    runCompositionExport.mockImplementationOnce(() => new Promise<ExportResult>(() => undefined));
    render(<Workspace />);
    await goToResult();
    fireEvent.click(screen.getByRole("button", { name: "Editar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));

    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    const dialog = screen.getByRole("dialog", { name: "Descargar imagen" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Descargar" }));
    expect(workspaceStore.getSnapshot().state.status).toBe("exporting");

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "editing",
      background: { kind: "color", value: "#c6f24e" },
    });
    expect(
      screen.getByText("Exportación cancelada. Tu composición sigue aquí."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();

    advance(4_000);
    expect(
      screen.queryByText("Exportación cancelada. Tu composición sigue aquí."),
    ).not.toBeInTheDocument();
  });
});

describe("Workspace export flow", () => {
  beforeEach(() => {
    vi.useRealTimers();
    workspaceStore.reset();
    releaseAllImageAssets();
    clearPendingUpload();
    appConfigState.aiBackgrounds = false;
  });

  afterEach(() => {
    releaseAllImageAssets();
    clearPendingUpload();
  });

  function seedEditing() {
    act(() => {
      workspaceStore.dispatch({
        type: "select_file",
        file: { name: "retrato.png", bytes: 100 },
      });
      workspaceStore.dispatch({
        type: "validation_ok",
        image: makeSourceImage({
          name: "retrato.png",
          width: 2048,
          height: 2560,
          previewUrl: "blob:retrato",
        }),
      });
      workspaceStore.dispatch({ type: "start_processing" });
      workspaceStore.dispatch({ type: "processing_succeeded" });
      workspaceStore.dispatch({ type: "edit" });
    });
  }

  function getExportDialog() {
    return screen.getByRole("dialog", { name: "Descargar imagen" });
  }

  it("opens from the panel, exports JPG 2048 with quality and keeps the selection", async () => {
    render(<Workspace />);
    seedEditing();

    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    let dialog = getExportDialog();
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
    expect(runCompositionExport).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("radio", { name: /JPG/ }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "2048 px" }));
    fireEvent.change(within(dialog).getByLabelText("Calidad"), { target: { value: "75" } });
    expect(within(dialog).getByText("1638 × 2048 px")).toBeInTheDocument();
    expect(within(dialog).getByText("No (fondo aplanado)")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Descargar" }));
    await waitFor(() => expect(workspaceStore.getSnapshot().state.status).toBe("exported"));

    expect(runCompositionExport).toHaveBeenCalledTimes(1);
    expect(runCompositionExport.mock.calls[0]?.[0]).toMatchObject({
      format: "jpg",
      size: "2048",
      quality: 75,
      image: { width: 2048, height: 2560 },
      background: { kind: "transparent" },
    });
    const result = await runCompositionExport.mock.results[0]?.value;
    expect(triggerDownload).toHaveBeenCalledWith(result.blob, result.filename);
    expect(result.filename).toBe("cutly-20261226-150405-abc123.jpg");
    expect(result.width).toBe(1638);
    expect(result.height).toBe(2048);
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();
    expect(screen.getByText(/Descargado cutly-20261226-150405-abc123\.jpg\./)).toBeInTheDocument();

    const panel = screen.getByRole("complementary", { name: "Panel del editor" });
    expect(within(panel).getByRole("heading", { name: "Descargado" })).toBeInTheDocument();
    expect(within(panel).getByText("cutly-20261226-150405-abc123.jpg")).toBeInTheDocument();
    expect(within(panel).getByText(/1638 × 2048 px/)).toBeInTheDocument();

    // La selección local del diálogo se conserva entre aperturas.
    fireEvent.click(within(panel).getByRole("button", { name: "Descargar otra vez" }));
    dialog = getExportDialog();
    expect(within(dialog).getByRole("radio", { name: /JPG/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: "2048 px" })).toBeChecked();
    expect(within(dialog).getByLabelText("Calidad")).toHaveValue("75");
  });

  it("cancels an in-flight export, aborts the work and ignores the late result", async () => {
    let resolveExport: ((value: ExportResult) => void) | undefined;
    let receivedSignal: AbortSignal | undefined;
    let receivedRequest: CompositionExportRequest | undefined;
    runCompositionExport.mockImplementationOnce((request: CompositionExportRequest) => {
      receivedRequest = request;
      receivedSignal = request.signal;
      return new Promise<ExportResult>((resolve) => {
        resolveExport = resolve;
      });
    });

    render(<Workspace />);
    seedEditing();
    fireEvent.click(screen.getAllByRole("button", { name: "Descargar" })[0] as HTMLElement);
    const dialog = getExportDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Descargar" }));

    await waitFor(() => expect(workspaceStore.getSnapshot().state.status).toBe("exporting"));
    expect(receivedSignal?.aborted).toBe(false);
    expect(
      within(dialog).getByRole("progressbar", { name: "Progreso de exportación" }),
    ).toHaveAttribute("aria-valuenow", "0");

    act(() => {
      receivedRequest?.onProgress?.(55);
    });
    expect(
      within(dialog).getByRole("progressbar", { name: "Progreso de exportación" }),
    ).toHaveAttribute("aria-valuenow", "55");

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(receivedSignal?.aborted).toBe(true);
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();

    await act(async () => {
      resolveExport?.(
        exportResultFor(receivedRequest ?? ({} as CompositionExportRequest), {
          width: 2048,
          height: 2560,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(triggerDownload).not.toHaveBeenCalled();
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
  });

  it("shows an actionable error with retry and succeeds on the next attempt", async () => {
    runCompositionExport.mockImplementationOnce((request: CompositionExportRequest) => {
      request.onProgress?.(10);
      return Promise.reject(new ExportError("canvas_limit", "demasiado grande"));
    });

    render(<Workspace />);
    seedEditing();
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Descargar" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "La imagen supera el límite del navegador",
      ),
    );
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
    expect(getExportDialog()).toHaveTextContent("Prueba con un tamaño menor, como 2048 px.");
    expect(triggerDownload).not.toHaveBeenCalled();

    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(workspaceStore.getSnapshot().state.status).toBe("exported"));
    expect(runCompositionExport).toHaveBeenCalledTimes(2);
    expect(runCompositionExport.mock.calls[1]?.[0]).toMatchObject({
      format: "png",
      size: "original",
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();
  });

  it("applies 2048 px from the error action and exports again", async () => {
    runCompositionExport.mockImplementationOnce(() =>
      Promise.reject(new ExportError("canvas_limit", "demasiado grande")),
    );

    render(<Workspace />);
    seedEditing();
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Descargar" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());

    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Usar 2048 px" }));
    await waitFor(() => expect(workspaceStore.getSnapshot().state.status).toBe("exported"));
    expect(runCompositionExport).toHaveBeenCalledTimes(2);
    expect(runCompositionExport.mock.calls[1]?.[0]).toMatchObject({ size: "2048" });
    const result = await runCompositionExport.mock.results[1]?.value;
    expect(result).toMatchObject({ width: 1638, height: 2048 });
    expect(triggerDownload).toHaveBeenCalledWith(result.blob, result.filename);
  });

  it("returns to editing with a download error when the browser blocks the save", async () => {
    triggerDownload.mockImplementationOnce(() => {
      throw new ExportError("download_failed", "sin descarga");
    });

    render(<Workspace />);
    seedEditing();
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Descargar" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("No se pudo iniciar la descarga"),
    );
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
    expect(triggerDownload).toHaveBeenCalledTimes(1);
    expect(
      within(getExportDialog()).queryByRole("button", { name: "Usar 2048 px" }),
    ).not.toBeInTheDocument();

    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(workspaceStore.getSnapshot().state.status).toBe("exported"));
    expect(triggerDownload).toHaveBeenCalledTimes(2);
  });

  it("reports browser-reduced dimensions in the toast and the panel", async () => {
    runCompositionExport.mockImplementationOnce((request: CompositionExportRequest) =>
      Promise.resolve(
        exportResultFor(request, {
          width: 1024,
          height: 1280,
          requestedWidth: 2048,
          requestedHeight: 2560,
          reduced: true,
        }),
      ),
    );

    render(<Workspace />);
    seedEditing();
    fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Descargar" }));
    await waitFor(() => expect(workspaceStore.getSnapshot().state.status).toBe("exported"));

    expect(
      screen.getByText(
        /Descargado cutly-20261226-150405-abc123\.png\. Se redujo el tamaño a 1024 × 1280 px por los límites del navegador\./,
      ),
    ).toBeInTheDocument();
    const panel = screen.getByRole("complementary", { name: "Panel del editor" });
    expect(
      within(panel).getByText(
        /Se redujo el tamaño a 1024 × 1280 px por los límites del navegador\./,
      ),
    ).toBeInTheDocument();
    expect(within(panel).getAllByText(/1024 × 1280 px/).length).toBeGreaterThanOrEqual(2);
  });

  it("closes the dialog without exporting via Cancelar, Escape and the backdrop", () => {
    render(<Workspace />);
    seedEditing();

    const open = () => {
      fireEvent.click(screen.getByRole("button", { name: "Descargar PNG" }));
      expect(getExportDialog()).toBeInTheDocument();
    };

    open();
    fireEvent.click(within(getExportDialog()).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");

    open();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");

    open();
    const backdrop = getExportDialog().parentElement?.querySelector(
      '[aria-hidden="true"]',
    ) as HTMLElement;
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop);
    expect(screen.queryByRole("dialog", { name: "Descargar imagen" })).not.toBeInTheDocument();
    expect(workspaceStore.getSnapshot().state.status).toBe("editing");
    expect(runCompositionExport).not.toHaveBeenCalled();
    expect(triggerDownload).not.toHaveBeenCalled();
  });
});

describe("Workspace AI backgrounds", () => {
  const originalRevoke = URL.revokeObjectURL;

  beforeEach(() => {
    vi.useRealTimers();
    workspaceStore.reset();
    releaseAllImageAssets();
    clearPendingUpload();
    prepareImageFile.mockReset();
    prepareImageFile.mockImplementation(async (picked: File) => ({
      ok: true,
      image: makeSourceImage({ name: picked.name, previewUrl: "blob:retrato" }),
    }));
    appConfigState.aiBackgrounds = true;
    requestAiBackground.mockReset();
    requestAiBackground.mockResolvedValue({
      ok: true,
      bytes: pngBytes(320, 400),
      width: 320,
      height: 400,
      provider: "local",
      model: "procedural-backgrounds",
      modelVersion: "abcdef12",
      costUsd: 0,
      disclosure: "generated-by-ai",
    });
    aiBackgroundObjectUrl.mockReset();
    aiBackgroundObjectUrl.mockReturnValue("blob:generated-ia");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    appConfigState.aiBackgrounds = false;
    URL.revokeObjectURL = originalRevoke;
    releaseAllImageAssets();
    clearPendingUpload();
  });

  function seedEditing() {
    act(() => {
      workspaceStore.dispatch({
        type: "select_file",
        file: { name: "retrato.png", bytes: 100 },
      });
      workspaceStore.dispatch({
        type: "validation_ok",
        image: makeSourceImage({ name: "retrato.png", previewUrl: "blob:retrato" }),
      });
      workspaceStore.dispatch({ type: "start_processing" });
      workspaceStore.dispatch({ type: "processing_succeeded" });
      workspaceStore.dispatch({ type: "edit" });
    });
  }

  async function generateFromEditor() {
    fireEvent.click(screen.getByRole("tab", { name: /IA/ }));
    fireEvent.change(screen.getByLabelText("Prompt"), {
      target: { value: "Estudio minimalista con luz cálida" },
    });
    const consent = screen.getByRole("checkbox");
    if (!(consent as HTMLInputElement).checked) {
      fireEvent.click(consent);
    }
    fireEvent.click(screen.getByRole("button", { name: "Generar fondo" }));
    await waitFor(() =>
      expect(screen.getByText(/Fondo aplicado: generado por IA/)).toBeInTheDocument(),
    );
  }

  it("generates, displays and revokes AI backgrounds through the workspace", async () => {
    const { unmount } = render(<Workspace />);
    seedEditing();
    await generateFromEditor();

    expect(aiBackgroundObjectUrl).toHaveBeenCalledTimes(1);
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "editing",
      background: { kind: "ai", prompt: "Estudio minimalista con luz cálida" },
    });
    expect(screen.getByText("Generado por IA")).toBeInTheDocument();
    expect(
      screen.getByAltText("Fondo generado por IA: Estudio minimalista con luz cálida"),
    ).toHaveAttribute("src", "blob:generated-ia");
    expect(screen.getByText(/Fondos IA vivos/).closest("li")).toHaveTextContent("1");

    // Salir de la composición libera el PNG generado.
    act(() => {
      workspaceStore.dispatch({ type: "reset" });
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:generated-ia");
    expect(screen.getByText(/Fondos IA vivos/).closest("li")).toHaveTextContent("0");
    unmount();
  });

  it("revokes the AI PNG when the history evicts it and on unmount", async () => {
    const { unmount } = render(<Workspace />);
    seedEditing();
    await generateFromEditor();

    act(() => {
      for (let index = 0; index < 21; index += 1) {
        workspaceStore.dispatch({
          type: "set_background",
          background: { kind: "color", value: index % 2 === 0 ? "#141b23" : "#f2b8a0" },
        });
      }
    });
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:generated-ia"));

    aiBackgroundObjectUrl.mockReturnValueOnce("blob:generated-second");
    await generateFromEditor();
    expect(aiBackgroundObjectUrl).toHaveBeenCalledTimes(2);
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:generated-second");
  });

  it("hides the AI tab when the feature flag is off", async () => {
    appConfigState.aiBackgrounds = false;
    render(<Workspace />);
    seedEditing();
    expect(screen.queryByRole("tab", { name: /IA/ })).not.toBeInTheDocument();
    expect(screen.getByText(/aiBackgrounds/)).toBeInTheDocument();
    expect(requestAiBackground).not.toHaveBeenCalled();
  });
});

describe("Workspace uploaded backgrounds", () => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  beforeEach(() => {
    vi.useRealTimers();
    workspaceStore.reset();
    releaseAllImageAssets();
    clearPendingUpload();
    prepareImageFile.mockReset();
    let counter = 0;
    URL.createObjectURL = vi.fn(() => {
      counter += 1;
      return `blob:fondo-${counter}`;
    });
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    releaseAllImageAssets();
    clearPendingUpload();
  });

  function seedResult() {
    act(() => {
      workspaceStore.dispatch({
        type: "select_file",
        file: { name: "retrato.png", bytes: 100 },
      });
      workspaceStore.dispatch({
        type: "validation_ok",
        image: makeSourceImage({ name: "retrato.png", previewUrl: "blob:retrato" }),
      });
      workspaceStore.dispatch({ type: "start_processing" });
      workspaceStore.dispatch({ type: "processing_succeeded" });
      workspaceStore.dispatch({ type: "edit" });
    });
  }

  it("validates own backgrounds, previews them and releases them when history evicts them", async () => {
    render(<Workspace />);
    seedResult();
    const uploadInput = () =>
      screen.getByLabelText("Subir una imagen de fondo") as HTMLInputElement;
    fireEvent.click(screen.getByRole("tab", { name: "Subir" }));

    const svg = new File([svgBytes() as BlobPart], "icono.svg", { type: "image/svg+xml" });
    fireEvent.change(uploadInput(), { target: { files: [svg] } });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/SVG/));
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    const png = new File([pngBytes(120, 80) as BlobPart], "mi-fondo.png", { type: "image/png" });
    fireEvent.change(uploadInput(), { target: { files: [png] } });
    await waitFor(() =>
      expect(screen.getByText(/Fondo aplicado: imagen propia/)).toBeInTheDocument(),
    );

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      status: "editing",
      background: { kind: "upload", name: "mi-fondo.png", fit: "cover" },
    });
    expect(screen.getByAltText("Fondo propio mi-fondo.png")).toHaveAttribute("src", "blob:fondo-1");
    const diagnostics = screen.getByText(/Fondos propios vivos/).closest("li");
    expect(diagnostics).toHaveTextContent("1");

    // Cambiar el encaje del fondo activo también usa su preview local.
    fireEvent.click(screen.getByRole("button", { name: "Encajar" }));
    expect(workspaceStore.getSnapshot().state).toMatchObject({
      background: { kind: "upload", fit: "contain" },
    });

    // El historial conserva el fondo mientras siga referenciado en algún paso.
    act(() => {
      workspaceStore.dispatch({
        type: "set_background",
        background: { kind: "color", value: "#c6f24e" },
      });
    });
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    expect(screen.getByText(/Fondos propios vivos/).closest("li")).toHaveTextContent("1");

    // Al desbordar el límite de 20 pasos el fondo sale del historial y se revoca.
    act(() => {
      for (let index = 0; index < 21; index += 1) {
        workspaceStore.dispatch({
          type: "set_background",
          background: { kind: "color", value: index % 2 === 0 ? "#141b23" : "#f2b8a0" },
        });
      }
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fondo-1");
    expect(screen.getByText(/Fondos propios vivos/).closest("li")).toHaveTextContent("0");
  });

  it("revokes remaining own backgrounds on reset and unmount", async () => {
    const { unmount } = render(<Workspace />);
    seedResult();
    fireEvent.click(screen.getByRole("tab", { name: "Subir" }));
    const png = new File([pngBytes(120, 80) as BlobPart], "otro.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Subir una imagen de fondo"), {
      target: { files: [png] },
    });
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));

    act(() => {
      workspaceStore.dispatch({ type: "reset" });
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fondo-1");
    unmount();
  });
});
