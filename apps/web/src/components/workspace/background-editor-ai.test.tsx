import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BackgroundEditor,
  type BackgroundEditorProps,
  type GeneratedBackgroundAsset,
} from "@/components/workspace/background-editor";
import { defaultAppConfig } from "@/lib/config/schema";
import { createHistory } from "@/lib/composition/history";
import { initialComposition, defaultTransform, type Background } from "@/lib/composition/model";
import { pngBytes, makeSourceImage } from "@/test-support/images";

const { requestAiBackground, aiBackgroundObjectUrl } = vi.hoisted(() => ({
  requestAiBackground: vi.fn(),
  aiBackgroundObjectUrl: vi.fn(),
}));

vi.mock("@/lib/ai/backgrounds-api", () => ({
  requestAiBackground,
  aiBackgroundObjectUrl,
}));

const image = makeSourceImage({
  name: "retrato.png",
  width: 2048,
  height: 2560,
  bytes: 3_400_000,
  type: "image/png",
});

function success(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    bytes: pngBytes(320, 400),
    width: 320,
    height: 400,
    provider: "local",
    model: "procedural-backgrounds",
    modelVersion: "abcdef12",
    costUsd: 0.001,
    disclosure: "generated-by-ai",
    ...overrides,
  };
}

function renderEditor(overrides: Partial<BackgroundEditorProps> = {}) {
  const dispatch = vi.fn();
  const notify = vi.fn();
  const onUploadBackground = vi.fn();
  const onGeneratedBackground = vi.fn();
  const props: BackgroundEditorProps = {
    image,
    background: { kind: "transparent" },
    transform: defaultTransform(),
    history: createHistory(initialComposition()),
    limits: defaultAppConfig.limits,
    aiEnabled: true,
    dispatch,
    notify,
    onUploadBackground,
    onGeneratedBackground,
    ...overrides,
  };
  const view = render(<BackgroundEditor {...props} />);
  return { dispatch, notify, onUploadBackground, onGeneratedBackground, ...view };
}

function openAiTab() {
  fireEvent.click(screen.getByRole("tab", { name: /IA/ }));
}

function fillConsentAndGenerate(prompt = "Estudio minimalista con luz cálida") {
  openAiTab();
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: prompt } });
  fireEvent.click(screen.getByRole("checkbox"));
  const generate = screen.getByRole("button", { name: "Generar fondo" });
  expect(generate).toBeEnabled();
  fireEvent.click(generate);
}

describe("BackgroundEditor AI tab", () => {
  beforeEach(() => {
    requestAiBackground.mockReset();
    aiBackgroundObjectUrl.mockReset();
    aiBackgroundObjectUrl.mockReturnValue("blob:generated-ai");
    requestAiBackground.mockResolvedValue(success());
  });

  it("hides the AI tab and shows the disabled note when the flag is off", () => {
    renderEditor({ aiEnabled: false });
    expect(screen.queryByRole("tab", { name: /IA/ })).not.toBeInTheDocument();
    expect(screen.getByText(/aiBackgrounds/)).toBeInTheDocument();
    expect(screen.queryByText("Privacidad y uso")).not.toBeInTheDocument();
  });

  it("falls back to the color tab for AI backgrounds when the flag is off", () => {
    renderEditor({
      aiEnabled: false,
      background: { kind: "ai", prompt: "Estudio" },
    });
    expect(screen.getByRole("tab", { name: "Color" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: /IA/ })).not.toBeInTheDocument();
  });

  it("keeps the AI background asset out of the panel when the flag is off", () => {
    const asset: GeneratedBackgroundAsset = {
      id: "ai_1",
      url: "blob:generated-ai",
      prompt: "Estudio",
      style: "photo",
      aspectRatio: "4:5",
      width: 320,
      height: 400,
      provider: "local",
      model: "procedural-backgrounds",
      modelVersion: "abcdef12",
      costUsd: 0,
      disclosure: "generated-by-ai",
    };
    renderEditor({
      aiEnabled: false,
      background: { kind: "ai", id: "ai_1", prompt: "Estudio" },
      generatedBackgrounds: { ai_1: asset },
    });
    expect(screen.queryByText("Fondo generado por IA")).not.toBeInTheDocument();
    expect(screen.getByText(/aiBackgrounds/)).toBeInTheDocument();
  });

  it("shows privacy notice, presets, consent and a disabled generate button by default", () => {
    renderEditor();
    openAiTab();

    expect(screen.getByRole("tab", { name: /IA/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Privacidad y uso")).toBeInTheDocument();
    expect(screen.getByText(/Tu prompt se envía al servicio de IA/)).toBeInTheDocument();
    expect(screen.getByText(/La moderación automática puede rechazar/)).toBeInTheDocument();
    expect(screen.getByLabelText("Prompt")).toHaveValue("");
    expect(screen.getByText(/0 de 300 caracteres/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar fondo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Estudio cálido" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Oficina con plantas" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Atardecer abstracto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Papel artesanal" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("shows the deterministic fallback note for an AI background without an asset", () => {
    renderEditor({ background: { kind: "ai", prompt: "Estudio minimalista" } });
    expect(screen.getByText(/Fondo IA de ejemplo sin imagen asociada/)).toBeInTheDocument();
  });

  it("applies presets and generates with the selected style and aspect ratio", async () => {
    const { dispatch, notify, onGeneratedBackground } = renderEditor();
    openAiTab();

    fireEvent.click(screen.getByRole("button", { name: "Oficina con plantas" }));
    expect(screen.getByLabelText("Prompt")).toHaveValue(
      "Oficina luminosa con plantas verdes y ventanales grandes",
    );
    expect(screen.getByRole("button", { name: "Oficina con plantas" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Generar fondo" })).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Generar fondo" }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(requestAiBackground).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: "Oficina luminosa con plantas verdes y ventanales grandes",
        style: "photo",
        aspectRatio: "4:5",
        signal: expect.any(AbortSignal),
      }),
    );
    const event = dispatch.mock.calls[0]?.[0] as {
      type: string;
      background: Extract<Background, { kind: "ai" }>;
    };
    expect(event.type).toBe("set_background");
    expect(event.background).toMatchObject({
      kind: "ai",
      prompt: "Oficina luminosa con plantas verdes y ventanales grandes",
      fit: "cover",
      style: "photo",
      aspectRatio: "4:5",
      origin: "generated",
      provider: "local",
      model: "procedural-backgrounds",
      modelVersion: "abcdef12",
      costUsd: 0.001,
      width: 320,
      height: 400,
      disclosure: "generated-by-ai",
    });
    expect(event.background.id).toMatch(/^ai_/);
    expect(notify).toHaveBeenCalledWith("Fondo aplicado: generado por IA.");
    expect(onGeneratedBackground).toHaveBeenCalledWith({
      id: event.background.id,
      url: "blob:generated-ai",
      prompt: "Oficina luminosa con plantas verdes y ventanales grandes",
      style: "photo",
      aspectRatio: "4:5",
      width: 320,
      height: 400,
      provider: "local",
      model: "procedural-backgrounds",
      modelVersion: "abcdef12",
      costUsd: 0.001,
      disclosure: "generated-by-ai",
    });
  });

  it("sends custom prompts, styles and aspect ratios", async () => {
    const { dispatch } = renderEditor();
    openAiTab();

    fireEvent.change(screen.getByLabelText("Prompt"), {
      target: { value: "Bosque de pinos con niebla al amanecer" },
    });
    expect(screen.getByText(/38 de 300 caracteres/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Estilo"), { target: { value: "illustration" } });
    fireEvent.change(screen.getByLabelText("Formato"), { target: { value: "16:9" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Generar fondo" }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(requestAiBackground).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: "Bosque de pinos con niebla al amanecer",
        style: "illustration",
        aspectRatio: "16:9",
      }),
    );
    expect(dispatch.mock.calls[0]?.[0]).toMatchObject({
      background: {
        kind: "ai",
        style: "illustration",
        aspectRatio: "16:9",
      },
    });
  });

  it("shows a moderation rejection and applies the Papel fallback", async () => {
    requestAiBackground.mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "PROMPT_REJECTED",
      detail: "El prompt infringe la política de contenido.",
      category: "safety",
    });
    const { dispatch, notify, onGeneratedBackground } = renderEditor();
    fillConsentAndGenerate("Fondo con contenido dañino");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("El prompt no cumple las normas");
    expect(alert).toHaveTextContent("El prompt infringe la política de contenido.");
    expect(onGeneratedBackground).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Usar fondo Papel" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "library", id: "paper", fit: "cover" },
    });
    expect(notify).toHaveBeenCalledWith("Fondo de respaldo aplicado: Papel.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("associates prompt and consent errors with their fields", async () => {
    requestAiBackground.mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "PROMPT_REJECTED",
      detail: "El prompt infringe la política.",
      category: "safety",
    });
    const first = renderEditor();
    fillConsentAndGenerate("Fondo con contenido dañino");
    await screen.findByRole("alert");
    const prompt = screen.getByLabelText("Prompt");
    expect(prompt).toHaveAttribute("aria-invalid", "true");
    const describedBy = (prompt.getAttribute("aria-describedby") ?? "").split(" ");
    expect(describedBy).toContain(screen.getByText("El prompt infringe la política.").id);
    first.unmount();

    requestAiBackground.mockResolvedValueOnce({
      ok: false,
      status: 403,
      code: "CONSENT_REQUIRED",
      detail: "Acepta el aviso de privacidad.",
    });
    renderEditor();
    fillConsentAndGenerate();
    await screen.findByRole("alert");
    const consent = screen.getByRole("checkbox");
    expect(consent).toHaveAttribute("aria-invalid", "true");
    expect(consent.getAttribute("aria-describedby")).toBeTruthy();
  });

  it("retries after an error and clears the error when editing", async () => {
    requestAiBackground
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        code: "RATE_LIMITED",
        detail: "Demasiados intentos.",
        retryAfter: 30,
      })
      .mockResolvedValueOnce(success());
    const { dispatch } = renderEditor();
    fillConsentAndGenerate();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Demasiados intentos");
    fireEvent.change(screen.getByLabelText("Prompt"), {
      target: { value: "Estudio minimalista con luz cálida y plantas" },
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Generar fondo" }));
    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(requestAiBackground).toHaveBeenCalledTimes(2);
  });

  it("retries via the alert button", async () => {
    requestAiBackground
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        code: "PROVIDER_ERROR",
        detail: "El generador falló.",
      })
      .mockResolvedValueOnce(success());
    const { dispatch } = renderEditor();
    fillConsentAndGenerate();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("El generador no está disponible");
    requestAiBackground.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(requestAiBackground).toHaveBeenCalledTimes(1);
  });

  it("maps failure codes to Spanish titles", async () => {
    const cases: Array<{ readonly code: string; readonly title: string }> = [
      { code: "CONSENT_REQUIRED", title: "Falta tu consentimiento" },
      { code: "BUDGET_EXCEEDED", title: "Límite de uso alcanzado" },
      { code: "INFERENCE_TIMEOUT", title: "La generación tardó demasiado" },
      { code: "FEATURE_DISABLED", title: "Función no disponible" },
      { code: "INVALID_OUTPUT", title: "El generador no está disponible" },
      { code: "MODEL_UNAVAILABLE", title: "El generador no está disponible" },
      { code: "RESOURCE_EXHAUSTED", title: "El generador no está disponible" },
      { code: "INTERNAL_ERROR", title: "No pudimos generar el fondo" },
    ];
    for (const testCase of cases) {
      requestAiBackground.mockResolvedValueOnce({
        ok: false,
        status: 503,
        code: testCase.code,
        detail: "Detalle de prueba.",
      });
      const view = renderEditor();
      fillConsentAndGenerate();
      const alert = await screen.findByRole("alert");
      expect(alert, testCase.code).toHaveTextContent(testCase.title);
      expect(alert).toHaveTextContent("Detalle de prueba.");
      view.unmount();
    }
  });

  it("shows a generic failure when the API client throws", async () => {
    requestAiBackground.mockRejectedValueOnce(new TypeError("network down"));
    const { dispatch } = renderEditor();
    fillConsentAndGenerate();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("El generador no está disponible");
    expect(alert).toHaveTextContent("No pudimos conectar con el generador. Inténtalo de nuevo.");
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("shows loading state and cancels generation without applying anything", async () => {
    let receivedSignal: AbortSignal | undefined;
    requestAiBackground.mockImplementation(
      (input: { readonly signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          receivedSignal = input.signal;
          input.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const { dispatch, notify } = renderEditor();
    fillConsentAndGenerate();

    expect(await screen.findByText(/Generando el fondo\. Puedes cancelar/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generando…" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(receivedSignal?.aborted).toBe(true);
    expect(notify).toHaveBeenCalledWith("Generación cancelada. No se aplicó ningún fondo.");
    expect(dispatch).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar fondo" })).toBeInTheDocument();
  });

  it("aborts an in-flight generation when unmounted", async () => {
    let receivedSignal: AbortSignal | undefined;
    requestAiBackground.mockImplementation(
      (input: { readonly signal?: AbortSignal }) =>
        new Promise(() => {
          receivedSignal = input.signal;
        }),
    );
    const view = renderEditor();
    fillConsentAndGenerate();
    await waitFor(() => expect(receivedSignal).toBeDefined());
    view.unmount();
    expect(receivedSignal?.aborted).toBe(true);
  });

  it("shows the active generated asset with metadata and disclosure", () => {
    const background: Background = {
      kind: "ai",
      id: "ai_1",
      prompt: "Estudio minimalista con luz cálida",
      fit: "cover",
      style: "photo",
      aspectRatio: "4:5",
      origin: "generated",
      provider: "local",
      model: "procedural-backgrounds",
      modelVersion: "abcdef12",
      costUsd: 0.001,
      width: 1024,
      height: 1280,
      disclosure: "generated-by-ai",
    };
    const asset: GeneratedBackgroundAsset = {
      id: "ai_1",
      url: "blob:asset-ai",
      prompt: "Estudio minimalista con luz cálida",
      style: "photo",
      aspectRatio: "4:5",
      width: 1024,
      height: 1280,
      provider: "local",
      model: "procedural-backgrounds",
      modelVersion: "abcdef12",
      costUsd: 0.001,
      disclosure: "generated-by-ai",
    };
    renderEditor({
      background,
      generatedBackgrounds: { ai_1: asset },
    });

    expect(screen.getByRole("tab", { name: /IA/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Fondo generado por IA")).toBeInTheDocument();
    const preview = screen.getByAltText(
      "Fondo generado por IA: Estudio minimalista con luz cálida",
    );
    expect(preview).toHaveAttribute("src", "blob:asset-ai");
    expect(screen.getByText(/Fotografía · 4:5 \(vertical\) · 1024 × 1280 px/)).toBeInTheDocument();
    expect(
      screen.getByText(/local · procedural-backgrounds · costo 0\.0010 USD/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Divulgación:/)).toBeInTheDocument();
    expect(screen.queryByText(/Fondo IA de ejemplo/)).not.toBeInTheDocument();
  });

  it("uses deterministic presets for gradient, library and upload tabs", () => {
    const { dispatch } = renderEditor();
    fireEvent.click(screen.getByRole("tab", { name: "Degradado" }));
    expect(screen.getByRole("button", { name: /Atardecer/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Fondos" }));
    expect(screen.getByText("Fondos curados")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Papel/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Subir" }));
    expect(screen.getByText("Subir una imagen de fondo")).toBeInTheDocument();
    expect(screen.getByText(/hasta 15 MB/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Color" }));
    fireEvent.click(screen.getByRole("button", { name: "Lima" }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "set_background",
      background: { kind: "color", value: "#c6f24e" },
    });
  });
});
