import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/workspace";
import { activeImageAssetCount, releaseAllImageAssets } from "@/lib/image/assets";
import { clearPendingUpload, stashPendingUpload } from "@/lib/image/pending-upload";
import { workspaceStore } from "@/lib/state/store";
import { makeSourceImage } from "@/test-support/images";

const { prepareImageFile } = vi.hoisted(() => ({ prepareImageFile: vi.fn() }));

vi.mock("@/lib/image/pipeline", () => ({ prepareImageFile }));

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

function finishExport() {
  for (let step = 0; step < 11; step += 1) {
    advance(180);
  }
  advance(300);
}

async function goToResult() {
  await pickFile();
  fireEvent.click(screen.getByRole("button", { name: "Quitar fondo" }));
  finishProcessing();
}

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
    expect(screen.getByRole("heading", { name: "Descargar imagen" })).toBeInTheDocument();
    finishExport();
    expect(screen.getByRole("heading", { name: "Descargado" })).toBeInTheDocument();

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
});
