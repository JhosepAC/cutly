"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import {
  backgroundCss,
  colorBackgrounds,
  gradientPreviewStyle,
} from "@/components/workspace/background-presentation";
import {
  aiBackgroundObjectUrl,
  requestAiBackground,
  type AiBackgroundApiFailure,
} from "@/lib/ai/backgrounds-api";
import {
  AI_BACKGROUND_ASPECT_RATIOS,
  AI_BACKGROUND_PRESETS,
  AI_BACKGROUND_PROMPT_MAX_LENGTH,
  AI_BACKGROUND_PROMPT_MIN_LENGTH,
  AI_BACKGROUND_STYLES,
  aspectRatioLabel,
  styleLabel,
  type AiBackgroundAspectRatio,
  type AiBackgroundStyle,
} from "@/lib/ai/backgrounds-policy";
import { normalizeHex } from "@/lib/composition/color";
import {
  addGradientStop,
  gradientPresets,
  presetGradient,
  removeGradientStop,
  sameGradient,
  updateGradientStop,
  type GradientPreset,
} from "@/lib/composition/gradient";
import { canRedo, canUndo } from "@/lib/composition/history";
import { backgroundManifest, getLibraryItem } from "@/lib/composition/library";
import type {
  Background,
  BackgroundFit,
  CompositionDoc,
  GradientStop,
  HistoryState,
  Transform,
} from "@/lib/composition/model";
import {
  centerTransform,
  coverTransform,
  createGeometry,
  fitTransform,
  resetTransform,
  rotateTransform,
  setTransformOffset,
  setTransformScale,
  toggleFlipX,
} from "@/lib/composition/transform";
import { validateBackgroundFile } from "@/lib/composition/upload";
import type { ImageLimits, InvalidReason, SourceImage } from "@/lib/image/types";
import { invalidMessage } from "@/lib/image/messages";
import type { WorkspaceEvent } from "@/lib/state/machine";

export interface UploadedBackgroundAsset {
  readonly url: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

export interface UploadedBackgroundInput {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly fit: BackgroundFit;
}

export interface GeneratedBackgroundAsset {
  readonly id: string;
  readonly url: string;
  readonly prompt: string;
  readonly style: AiBackgroundStyle;
  readonly aspectRatio: AiBackgroundAspectRatio;
  readonly width: number;
  readonly height: number;
  readonly provider: string;
  readonly model: string;
  readonly modelVersion: string;
  readonly costUsd: number;
  readonly disclosure: "generated-by-ai";
}

type TabId = "color" | "gradient" | "library" | "upload" | "ai";

export interface BackgroundEditorProps {
  readonly image: SourceImage;
  readonly background: Background;
  readonly transform: Transform;
  readonly history: HistoryState<CompositionDoc>;
  readonly limits: ImageLimits;
  readonly aiEnabled: boolean;
  readonly uploadedBackgrounds?: Readonly<Record<string, UploadedBackgroundAsset>>;
  readonly generatedBackgrounds?: Readonly<Record<string, GeneratedBackgroundAsset>>;
  readonly dispatch: (event: WorkspaceEvent) => void;
  readonly notify: (message: string) => void;
  readonly onUploadBackground: (input: UploadedBackgroundInput) => void;
  readonly onGeneratedBackground?: (asset: GeneratedBackgroundAsset) => void;
}

function tabForBackground(background: Background): TabId {
  switch (background.kind) {
    case "color":
    case "transparent":
      return "color";
    case "gradient":
      return "gradient";
    case "library":
      return "library";
    case "upload":
      return "upload";
    case "ai":
      return "ai";
  }
}

const defaultGradientPreset = presetGradient(gradientPresets[0] as GradientPreset);
const defaultGradient = {
  stops: defaultGradientPreset.stops,
  angle: defaultGradientPreset.angle,
};

function makeUploadId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `bg_${crypto.randomUUID()}`;
  }
  return `bg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeAiBackgroundId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `ai_${crypto.randomUUID()}`;
  }
  return `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

type AiGenerationState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "success"; readonly id: string }
  | { readonly status: "error"; readonly failure: AiBackgroundApiFailure };

export function BackgroundEditor({
  image,
  background,
  transform,
  history,
  limits,
  aiEnabled,
  uploadedBackgrounds = {},
  generatedBackgrounds = {},
  dispatch,
  notify,
  onUploadBackground,
  onGeneratedBackground,
}: BackgroundEditorProps) {
  const geometry = createGeometry({ width: image.width, height: image.height });
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const initial = tabForBackground(background);
    return initial === "ai" && !aiEnabled ? "color" : initial;
  });

  const [hexInput, setHexInput] = useState(() =>
    (background.kind === "color" ? background.value : "#c6f24e").toUpperCase(),
  );
  const [rememberedGradient, setRememberedGradient] = useState<{
    readonly stops: readonly GradientStop[];
    readonly angle: number;
  }>(() =>
    background.kind === "gradient"
      ? { stops: background.stops, angle: background.angle }
      : defaultGradient,
  );
  const [rememberedLibraryId, setRememberedLibraryId] = useState<string | null>(() =>
    background.kind === "library"
      ? background.id
      : background.kind === "upload"
        ? null
        : (backgroundManifest.items[0]?.id ?? null),
  );
  const [backgroundFit, setBackgroundFit] = useState<BackgroundFit>(() =>
    background.kind === "library" || background.kind === "upload" ? background.fit : "cover",
  );
  const [rememberedUploadId, setRememberedUploadId] = useState<string | null>(() =>
    background.kind === "upload" ? background.id : null,
  );
  const [uploadState, setUploadState] = useState<
    | { readonly status: "idle" }
    | { readonly status: "validating"; readonly name: string }
    | { readonly status: "error"; readonly reason: InvalidReason }
  >({ status: "idle" });
  const uploadController = useRef<AbortController | null>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiStyle, setAiStyle] = useState<AiBackgroundStyle>("photo");
  const [aiAspectRatio, setAiAspectRatio] = useState<AiBackgroundAspectRatio>("4:5");
  const [aiConsent, setAiConsent] = useState(false);
  const [aiState, setAiState] = useState<AiGenerationState>({ status: "idle" });
  const aiController = useRef<AbortController | null>(null);
  const hexHintId = useId();
  const uploadErrorTitleId = useId();
  const aiPromptHintId = useId();
  const aiConsentHintId = useId();
  const aiErrorTitleId = useId();
  const aiErrorDetailId = useId();

  // Sincroniza el hex con cambios externos (presets, undo/redo) durante el
  // render, sin un efecto que provoque renders en cascada.
  const activeColor = background.kind === "color" ? background.value : null;
  const [syncedColor, setSyncedColor] = useState(activeColor);
  if (activeColor !== syncedColor) {
    setSyncedColor(activeColor);
    if (activeColor) {
      setHexInput(activeColor.toUpperCase());
    }
  }

  useEffect(() => {
    return () => {
      uploadController.current?.abort();
      aiController.current?.abort();
    };
  }, []);

  const tabs: readonly { readonly id: TabId; readonly label: string; readonly badge?: string }[] = [
    { id: "color", label: "Color" },
    { id: "gradient", label: "Degradado" },
    { id: "library", label: "Fondos" },
    { id: "upload", label: "Subir" },
    ...(aiEnabled ? [{ id: "ai" as const, label: "IA", badge: "Beta" }] : []),
  ];

  const displayedGradient =
    background.kind === "gradient"
      ? { stops: background.stops, angle: background.angle }
      : rememberedGradient;
  const selectedLibraryId = background.kind === "library" ? background.id : rememberedLibraryId;
  const displayedUploadId = background.kind === "upload" ? background.id : rememberedUploadId;
  const displayedFit =
    background.kind === "library" || background.kind === "upload" ? background.fit : backgroundFit;
  const displayColor =
    normalizeHex(hexInput) ?? (background.kind === "color" ? background.value : "#c6f24e");

  function selectBackground(next: Background, message: string): void {
    dispatch({ type: "set_background", background: next });
    notify(message);
  }

  function applyColor(value: string): void {
    const normalized = normalizeHex(value);
    if (!normalized) {
      return;
    }
    const next: Background = { kind: "color", value: normalized };
    dispatch({ type: "set_background", background: next });
    notify("Fondo aplicado: color.");
  }

  function applyGradient(next: {
    readonly stops: readonly GradientStop[];
    readonly angle: number;
  }): void {
    setRememberedGradient(next);
    const backgroundNext: Background = {
      kind: "gradient",
      stops: next.stops,
      angle: next.angle,
    };
    dispatch({ type: "set_background", background: backgroundNext });
    notify("Fondo aplicado: degradado.");
  }

  function applyLibrary(id: string, fit: BackgroundFit): void {
    setRememberedLibraryId(id);
    setBackgroundFit(fit);
    const item = getLibraryItem(id);
    selectBackground(
      { kind: "library", id, fit },
      `Fondo aplicado: ${item?.name ?? "biblioteca"}.`,
    );
  }

  function applyLibraryFit(fit: BackgroundFit): void {
    setBackgroundFit(fit);
    if (background.kind === "library") {
      applyLibrary(background.id, fit);
    } else if (background.kind === "upload") {
      applyUploadFit(fit);
    }
  }

  function applyUploadFit(fit: BackgroundFit, uploadId = displayedUploadId): void {
    setBackgroundFit(fit);
    if (background.kind === "upload" && uploadId === background.id) {
      selectBackground(
        { kind: "upload", id: background.id, name: background.name, fit },
        "Fondo aplicado: imagen propia.",
      );
      return;
    }
    if (uploadId) {
      const asset = uploadedBackgrounds[uploadId];
      if (asset) {
        selectBackground(
          { kind: "upload", id: uploadId, name: asset.name, fit },
          "Fondo aplicado: imagen propia.",
        );
      }
    }
  }

  async function handleBackgroundFile(file: File | undefined): Promise<void> {
    if (!file) {
      return;
    }
    uploadController.current?.abort();
    const controller = new AbortController();
    uploadController.current = controller;
    setUploadState({ status: "validating", name: file.name });
    try {
      const result = await validateBackgroundFile(file, limits, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      if (!result.ok) {
        setUploadState({ status: "error", reason: result.reason });
        return;
      }
      const url =
        typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : "blob:background";
      const id = makeUploadId();
      const fit = backgroundFit;
      setRememberedUploadId(id);
      setUploadState({ status: "idle" });
      onUploadBackground({
        id,
        name: file.name,
        url,
        width: result.width,
        height: result.height,
        fit,
      });
      notify("Fondo aplicado: imagen propia.");
    } catch {
      if (!controller.signal.aborted) {
        setUploadState({ status: "error", reason: "damaged" });
      }
    }
  }

  function applyAiPreset(preset: (typeof AI_BACKGROUND_PRESETS)[number]): void {
    setAiPrompt(preset.prompt);
    setAiStyle(preset.style);
    setAiAspectRatio(preset.aspectRatio);
    setAiState({ status: "idle" });
  }

  function cancelAiGeneration(): void {
    aiController.current?.abort();
    aiController.current = null;
    setAiState({ status: "idle" });
    notify("Generación cancelada. No se aplicó ningún fondo.");
  }

  async function handleGenerateAi(promptOverride?: string): Promise<void> {
    const prompt = (promptOverride ?? aiPrompt).trim();
    if (!aiConsent) {
      setAiState({
        status: "error",
        failure: {
          ok: false,
          status: 403,
          code: "CONSENT_REQUIRED",
          detail: "Acepta el aviso de privacidad antes de generar el fondo.",
        },
      });
      return;
    }
    if (
      prompt.length < AI_BACKGROUND_PROMPT_MIN_LENGTH ||
      prompt.length > AI_BACKGROUND_PROMPT_MAX_LENGTH
    ) {
      setAiState({
        status: "error",
        failure: {
          ok: false,
          status: 422,
          code: "PROMPT_REJECTED",
          detail: `El prompt debe tener entre ${AI_BACKGROUND_PROMPT_MIN_LENGTH} y ${AI_BACKGROUND_PROMPT_MAX_LENGTH} caracteres.`,
          category: "format",
        },
      });
      return;
    }

    aiController.current?.abort();
    const controller = new AbortController();
    aiController.current = controller;
    setAiState({ status: "loading" });

    try {
      const result = await requestAiBackground({
        prompt,
        style: aiStyle,
        aspectRatio: aiAspectRatio,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      if (!result.ok) {
        setAiState({ status: "error", failure: result });
        return;
      }

      const id = makeAiBackgroundId();
      const asset: GeneratedBackgroundAsset = {
        id,
        url: aiBackgroundObjectUrl(result.bytes),
        prompt,
        style: aiStyle,
        aspectRatio: aiAspectRatio,
        width: result.width,
        height: result.height,
        provider: result.provider,
        model: result.model,
        modelVersion: result.modelVersion,
        costUsd: result.costUsd,
        disclosure: "generated-by-ai",
      };
      onGeneratedBackground?.(asset);
      setAiState({ status: "success", id });
      selectBackground(
        {
          kind: "ai",
          id,
          prompt,
          fit: "cover",
          style: aiStyle,
          aspectRatio: aiAspectRatio,
          origin: "generated",
          provider: result.provider,
          model: result.model,
          modelVersion: result.modelVersion,
          costUsd: result.costUsd,
          width: result.width,
          height: result.height,
          disclosure: "generated-by-ai",
        },
        "Fondo aplicado: generado por IA.",
      );
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
        return;
      }
      setAiState({
        status: "error",
        failure: {
          ok: false,
          status: 503,
          code: "MODEL_UNAVAILABLE",
          detail: "No pudimos conectar con el generador. Inténtalo de nuevo.",
        },
      });
    } finally {
      if (aiController.current === controller) {
        aiController.current = null;
      }
    }
  }

  function applyAiFallback(): void {
    applyLibrary("paper", "cover");
    setAiState({ status: "idle" });
    notify("Fondo de respaldo aplicado: Papel.");
  }

  const transformChange = (next: Transform): void => {
    dispatch({ type: "set_transform", transform: next });
  };

  const hexValid = normalizeHex(hexInput) !== null;
  const undoAvailable = canUndo(history);
  const redoAvailable = canRedo(history);
  const uploadAsset = displayedUploadId ? uploadedBackgrounds[displayedUploadId] : undefined;
  const activeAiAsset =
    background.kind === "ai" && background.id ? generatedBackgrounds[background.id] : undefined;
  const aiPromptLength = aiPrompt.trim().length;
  const aiBusy = aiState.status === "loading";
  const aiCanGenerate =
    aiConsent &&
    aiPromptLength >= AI_BACKGROUND_PROMPT_MIN_LENGTH &&
    aiPromptLength <= AI_BACKGROUND_PROMPT_MAX_LENGTH &&
    !aiBusy;
  const selectedLibraryItem = selectedLibraryId ? getLibraryItem(selectedLibraryId) : undefined;
  const activeGradient = displayedGradient;
  const aiErrorCode = aiState.status === "error" ? aiState.failure.code : null;
  const aiPromptInvalid = aiErrorCode === "PROMPT_REJECTED";
  const aiConsentInvalid = aiErrorCode === "CONSENT_REQUIRED";

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void {
    const index = tabs.findIndex((tab) => tab.id === activeTab);
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex === null) {
      return;
    }
    event.preventDefault();
    const next = tabs[nextIndex];
    if (!next) {
      return;
    }
    setActiveTab(next.id);
    const button = document.getElementById(`tab-${next.id}`);
    button?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="Tipo de fondo"
        className="flex flex-wrap gap-1 rounded-[var(--radius-md)] bg-subtle p-1"
      >
        {tabs.map((tab) => {
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={handleTabKeyDown}
              className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] ${
                selected
                  ? "bg-panel text-ink shadow-[var(--shadow-sm)]"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {tab.label}
              {tab.badge ? (
                <span className="rounded-[var(--radius-full)] border border-line px-1.5 text-[10px] font-semibold tracking-wide uppercase">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        id="panel-color"
        role="tabpanel"
        aria-labelledby="tab-color"
        tabIndex={0}
        hidden={activeTab !== "color"}
        className="mt-4"
      >
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Colores de estudio</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <BackgroundButton
              label="Sin fondo"
              selected={background.kind === "transparent"}
              onClick={() =>
                selectBackground({ kind: "transparent" }, "Fondo aplicado: sin fondo.")
              }
              presentation={backgroundCss({ kind: "transparent" })}
            />
            {colorBackgrounds.map((color) => (
              <BackgroundButton
                key={color.value}
                label={color.label}
                selected={background.kind === "color" && background.value === color.value}
                onClick={() =>
                  selectBackground({ kind: "color", value: color.value }, "Fondo aplicado: color.")
                }
                presentation={backgroundCss({ kind: "color", value: color.value })}
              />
            ))}
          </div>
        </fieldset>

        <div className="mt-4">
          <label htmlFor="hex-input" className="text-sm font-semibold text-ink">
            Color personalizado
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              id="hex-input"
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              value={hexInput}
              aria-label="Color personalizado"
              aria-describedby={hexHintId}
              aria-invalid={!hexValid}
              onChange={(event) => {
                const value = event.target.value;
                setHexInput(value);
                if (normalizeHex(value)) {
                  applyColor(value);
                }
              }}
              className="h-11 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-line-strong bg-panel px-3 font-mono text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
            />
            <input
              type="color"
              aria-label="Elegir color personalizado"
              value={displayColor}
              onChange={(event) => {
                setHexInput(event.target.value.toUpperCase());
                applyColor(event.target.value);
              }}
              className="h-11 w-14 cursor-pointer rounded-[var(--radius-sm)] border border-line bg-panel p-1"
            />
          </div>
          <p
            id={hexHintId}
            className={`mt-1 text-xs ${hexValid ? "text-ink-muted" : "text-danger"}`}
            role={hexValid ? undefined : "alert"}
          >
            {hexValid
              ? "Hex de 6 dígitos. El cambio se aplica en vivo."
              : "Usa un hex de 6 dígitos, por ejemplo #C6F24E."}
          </p>
        </div>
      </div>

      <div
        id="panel-gradient"
        role="tabpanel"
        aria-labelledby="tab-gradient"
        tabIndex={0}
        hidden={activeTab !== "gradient"}
        className="mt-4"
      >
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Degradados</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {gradientPresets.map((preset) => (
              <BackgroundButton
                key={preset.id}
                label={preset.label}
                selected={
                  background.kind === "gradient" &&
                  sameGradient(
                    { stops: background.stops, angle: background.angle },
                    { stops: preset.stops, angle: preset.angle },
                  )
                }
                onClick={() => {
                  const gradient = presetGradient(preset);
                  applyGradient({ stops: gradient.stops, angle: gradient.angle });
                }}
                presentation={{ style: gradientPreviewStyle(preset.stops, preset.angle) }}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-4 min-w-0">
          <legend className="text-sm font-semibold text-ink">Editar degradado</legend>
          <div className="mt-2 space-y-3">
            {activeGradient.stops.map((stop, index) => (
              <div
                key={`stop-${index}`}
                className="rounded-[var(--radius-sm)] border border-line bg-subtle p-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={`Color del stop ${index + 1}`}
                    value={normalizeHex(stop.color) ?? "#000000"}
                    onChange={(event) =>
                      applyGradient({
                        stops: updateGradientStop(activeGradient.stops, index, {
                          color: event.target.value,
                        }),
                        angle: activeGradient.angle,
                      })
                    }
                    className="h-11 w-12 cursor-pointer rounded-[var(--radius-sm)] border border-line bg-panel p-1"
                  />
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-xs text-ink-secondary">
                    <span className="whitespace-nowrap">Posición {index + 1}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(stop.position)}
                      aria-label={`Posición del stop ${index + 1}`}
                      onChange={(event) =>
                        applyGradient({
                          stops: updateGradientStop(activeGradient.stops, index, {
                            position: Number(event.target.value),
                          }),
                          angle: activeGradient.angle,
                        })
                      }
                      className="h-11 min-w-0 flex-1 cursor-pointer accent-[var(--color-action)]"
                    />
                    <output className="w-9 text-right tabular-nums">
                      {Math.round(stop.position)}%
                    </output>
                  </label>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {activeGradient.stops.length < 3 ? (
                <Button
                  variant="secondary"
                  size="compact"
                  className="min-h-11"
                  onClick={() =>
                    applyGradient({
                      stops: addGradientStop(activeGradient.stops),
                      angle: activeGradient.angle,
                    })
                  }
                >
                  Añadir stop
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="compact"
                  className="min-h-11"
                  onClick={() =>
                    applyGradient({
                      stops: removeGradientStop(activeGradient.stops, 1),
                      angle: activeGradient.angle,
                    })
                  }
                >
                  Quitar stop central
                </Button>
              )}
            </div>
            <label className="block text-xs font-medium text-ink-secondary">
              <span>Ángulo</span>
              <span className="ml-2">
                <output>{Math.round(activeGradient.angle)}°</output>
              </span>
              <input
                type="range"
                min={0}
                max={359}
                step={1}
                value={Math.round(activeGradient.angle)}
                aria-label="Ángulo del degradado"
                aria-valuetext={`${Math.round(activeGradient.angle)} grados`}
                onChange={(event) =>
                  applyGradient({
                    stops: activeGradient.stops,
                    angle: Number(event.target.value),
                  })
                }
                className="mt-1 h-11 w-full cursor-pointer accent-[var(--color-action)]"
              />
            </label>
          </div>
        </fieldset>
      </div>

      <div
        id="panel-library"
        role="tabpanel"
        aria-labelledby="tab-library"
        tabIndex={0}
        hidden={activeTab !== "library"}
        className="mt-4"
      >
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Fondos curados</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {backgroundManifest.items.map((item) => {
              const selected = background.kind === "library" && background.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => applyLibrary(item.id, displayedFit)}
                  className={`flex min-h-14 cursor-pointer flex-col items-start gap-1 overflow-hidden rounded-[var(--radius-sm)] border p-1.5 text-left text-xs font-medium text-ink-secondary transition-colors ${
                    selected
                      ? "border-link ring-2 ring-[var(--color-focus)]"
                      : "border-line hover:border-line-strong"
                  }`}
                >
                  <span className="relative block h-20 w-full overflow-hidden rounded-[4px] border border-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.thumb}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    {selected ? (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-panel/90 text-xs font-bold text-ink"
                      >
                        ✓
                      </span>
                    ) : null}
                  </span>
                  <span className="flex w-full items-center justify-between gap-1 px-0.5">
                    <span>{item.name}</span>
                    {selected ? <span className="sr-only">Seleccionado</span> : null}
                  </span>
                  <span className="px-0.5 text-[11px] font-normal text-ink-muted">
                    {item.attribution}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <div role="group" aria-label="Encaje de la imagen de fondo" className="mt-3 flex gap-2">
          <Button
            size="compact"
            variant={backgroundFit === "cover" ? "primary" : "secondary"}
            aria-pressed={backgroundFit === "cover"}
            className="min-h-11 flex-1"
            onClick={() => applyLibraryFit("cover")}
          >
            Cubrir
          </Button>
          <Button
            size="compact"
            variant={backgroundFit === "contain" ? "primary" : "secondary"}
            aria-pressed={backgroundFit === "contain"}
            className="min-h-11 flex-1"
            onClick={() => applyLibraryFit("contain")}
          >
            Encajar
          </Button>
        </div>
        {selectedLibraryItem ? (
          <p className="mt-3 rounded-[var(--radius-sm)] bg-subtle p-2 text-xs text-ink-secondary">
            <strong className="text-ink">{selectedLibraryItem.name}.</strong>{" "}
            {selectedLibraryItem.description} Licencia{" "}
            <a
              href={selectedLibraryItem.licenseUrl}
              target="_blank"
              rel="noreferrer"
              className="text-link underline"
            >
              {selectedLibraryItem.license}
            </a>{" "}
            · {selectedLibraryItem.attribution}.
          </p>
        ) : null}
        <p className="mt-2 text-xs text-ink-muted">
          Todos los fondos son propios, con licencia CC0 para uso comercial y atribución visible.
        </p>
      </div>

      <div
        id="panel-upload"
        role="tabpanel"
        aria-labelledby="tab-upload"
        tabIndex={0}
        hidden={activeTab !== "upload"}
        className="mt-4"
      >
        <label
          htmlFor="bg-input"
          className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border-2 border-dashed border-line-strong bg-panel px-3 py-4 text-center transition-colors hover:border-link focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)]"
        >
          <span className="text-2xl text-link" aria-hidden="true">
            ↑
          </span>
          <strong className="text-sm font-semibold text-ink">Subir una imagen de fondo</strong>
          <span className="text-xs text-ink-muted">
            JPG, PNG o WebP · hasta 15 MB · sin SVG, GIF animado ni HEIC
          </span>
          <input
            id="bg-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Subir una imagen de fondo"
            aria-invalid={uploadState.status === "error" || undefined}
            aria-describedby={uploadState.status === "error" ? uploadErrorTitleId : undefined}
            className="sr-only"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void handleBackgroundFile(file);
            }}
          />
        </label>
        <p className="mt-2 text-xs text-ink-muted">
          El fondo se queda en tu navegador. No se sube al servidor.
        </p>
        {uploadState.status === "validating" ? (
          <p className="mt-2 text-sm text-ink-secondary" role="status" aria-live="polite">
            Comprobando {uploadState.name}…
          </p>
        ) : null}
        {uploadState.status === "error" ? (
          <div
            role="alert"
            aria-labelledby={uploadErrorTitleId}
            className="mt-3 rounded-[var(--radius-md)] border border-danger bg-danger-bg p-3 text-sm text-danger"
          >
            <p id={uploadErrorTitleId} className="font-semibold">
              {invalidMessage(uploadState.reason, limits).title}
            </p>
            <p className="mt-1">{invalidMessage(uploadState.reason, limits).body}</p>
          </div>
        ) : null}

        {uploadAsset ? (
          <div className="mt-4 flex items-center gap-3 rounded-[var(--radius-md)] border border-line bg-subtle p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={uploadAsset.url}
              alt={`Fondo propio ${uploadAsset.name}`}
              className="size-14 shrink-0 rounded-[var(--radius-sm)] border border-line object-cover"
            />
            <div className="min-w-0 text-xs text-ink-secondary">
              <p className="truncate text-sm font-semibold text-ink">{uploadAsset.name}</p>
              <p>
                {uploadAsset.width} × {uploadAsset.height} px · solo en tu navegador
              </p>
            </div>
          </div>
        ) : null}

        <div role="group" aria-label="Encaje de la imagen propia" className="mt-3 flex gap-2">
          <Button
            size="compact"
            variant={displayedFit === "cover" ? "primary" : "secondary"}
            aria-pressed={displayedFit === "cover"}
            className="min-h-11 flex-1"
            onClick={() => applyUploadFit("cover")}
          >
            Cubrir
          </Button>
          <Button
            size="compact"
            variant={displayedFit === "contain" ? "primary" : "secondary"}
            aria-pressed={displayedFit === "contain"}
            className="min-h-11 flex-1"
            onClick={() => applyUploadFit("contain")}
          >
            Encajar
          </Button>
        </div>
      </div>

      {aiEnabled ? (
        <div
          id="panel-ai"
          role="tabpanel"
          aria-labelledby="tab-ai"
          tabIndex={0}
          hidden={activeTab !== "ai"}
          className="mt-4"
        >
          <p className="text-sm text-ink-secondary">
            Describe el fondo que quieres. La generación es opcional, pasa por moderación y la
            imagen se marca como generada por IA.
          </p>

          <div className="mt-3 rounded-[var(--radius-md)] border border-line bg-subtle p-3 text-xs text-ink-secondary">
            <p className="font-semibold text-ink">Privacidad y uso</p>
            <p className="mt-1">
              Tu prompt se envía al servicio de IA para crear el fondo. No incluyas datos
              personales, enlaces ni información sensible. No guardamos el prompt en nuestros
              registros y la imagen generada se queda en tu navegador.
            </p>
          </div>

          <fieldset className="mt-4">
            <legend className="text-sm font-semibold text-ink">Describe el fondo</legend>
            <label
              htmlFor="ai-prompt"
              className="mt-2 block text-xs font-medium text-ink-secondary"
            >
              Prompt
            </label>
            <textarea
              id="ai-prompt"
              rows={3}
              maxLength={AI_BACKGROUND_PROMPT_MAX_LENGTH}
              value={aiPrompt}
              aria-invalid={aiPromptInvalid || undefined}
              aria-describedby={
                aiPromptInvalid ? `${aiPromptHintId} ${aiErrorDetailId}` : aiPromptHintId
              }
              onChange={(event) => {
                setAiPrompt(event.target.value);
                if (aiState.status === "error") {
                  setAiState({ status: "idle" });
                }
              }}
              placeholder="Estudio minimalista con luz cálida y sombras suaves"
              className="mt-1 w-full resize-y rounded-[var(--radius-sm)] border border-line-strong bg-panel px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
            />
            <p id={aiPromptHintId} className="mt-1 text-xs text-ink-muted">
              {aiPromptLength} de {AI_BACKGROUND_PROMPT_MAX_LENGTH} caracteres · mínimo{" "}
              {AI_BACKGROUND_PROMPT_MIN_LENGTH}
            </p>
          </fieldset>

          <fieldset className="mt-4">
            <legend className="text-sm font-semibold text-ink">Presets</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {AI_BACKGROUND_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  size="compact"
                  variant={aiPrompt === preset.prompt ? "primary" : "secondary"}
                  aria-pressed={aiPrompt === preset.prompt}
                  className="min-h-11"
                  onClick={() => applyAiPreset(preset)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </fieldset>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-ink-secondary">
              <span>Estilo</span>
              <select
                value={aiStyle}
                onChange={(event) => setAiStyle(event.target.value as AiBackgroundStyle)}
                className="mt-1 h-11 w-full rounded-[var(--radius-sm)] border border-line-strong bg-panel px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
              >
                {AI_BACKGROUND_STYLES.map((style) => (
                  <option key={style.value} value={style.value}>
                    {style.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-ink-secondary">
              <span>Formato</span>
              <select
                value={aiAspectRatio}
                onChange={(event) =>
                  setAiAspectRatio(event.target.value as AiBackgroundAspectRatio)
                }
                className="mt-1 h-11 w-full rounded-[var(--radius-sm)] border border-line-strong bg-panel px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
              >
                {AI_BACKGROUND_ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio.value} value={ratio.value}>
                    {ratio.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-2 py-1.5 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={aiConsent}
              aria-invalid={aiConsentInvalid || undefined}
              aria-describedby={
                aiConsentInvalid ? `${aiConsentHintId} ${aiErrorDetailId}` : aiConsentHintId
              }
              onChange={(event) => {
                setAiConsent(event.target.checked);
                if (aiState.status === "error" && aiState.failure.code === "CONSENT_REQUIRED") {
                  setAiState({ status: "idle" });
                }
              }}
              className="mt-0.5 size-6 shrink-0 accent-[var(--color-action)]"
            />
            <span>
              Acepto que mi prompt se envíe al servicio de IA y que la imagen se identifique como
              generada por IA.
            </span>
          </label>
          <p id={aiConsentHintId} className="mt-1 text-xs text-ink-muted">
            La moderación automática puede rechazar el prompt sin generar ni conservar la imagen.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11 flex-1"
              disabled={!aiCanGenerate}
              aria-busy={aiBusy}
              onClick={() => void handleGenerateAi()}
            >
              {aiBusy ? "Generando…" : "Generar fondo"}
            </Button>
            {aiBusy ? (
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                onClick={cancelAiGeneration}
              >
                Cancelar
              </Button>
            ) : null}
          </div>

          {aiState.status === "loading" ? (
            <p role="status" aria-live="polite" className="mt-2 text-sm text-ink-secondary">
              Generando el fondo. Puedes cancelar y seguir editando.
            </p>
          ) : null}

          {aiState.status === "error" ? (
            <div
              role="alert"
              aria-labelledby={aiErrorTitleId}
              className="mt-3 rounded-[var(--radius-md)] border border-danger bg-danger-bg p-3 text-sm text-danger"
            >
              <p id={aiErrorTitleId} className="font-semibold">
                {aiFailureTitle(aiState.failure)}
              </p>
              <p id={aiErrorDetailId} className="mt-1">
                {aiState.failure.detail}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="compact"
                  className="min-h-11"
                  onClick={() => void handleGenerateAi()}
                >
                  Reintentar
                </Button>
                <Button
                  type="button"
                  size="compact"
                  variant="secondary"
                  className="min-h-11"
                  onClick={applyAiFallback}
                >
                  Usar fondo Papel
                </Button>
              </div>
            </div>
          ) : null}

          {activeAiAsset ? (
            <div className="mt-4 rounded-[var(--radius-md)] border border-line bg-subtle p-3">
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeAiAsset.url}
                  alt={`Fondo generado por IA: ${activeAiAsset.prompt}`}
                  className="size-16 shrink-0 rounded-[var(--radius-sm)] border border-line object-cover"
                />
                <div className="min-w-0 text-xs text-ink-secondary">
                  <p className="text-sm font-semibold text-ink">Fondo generado por IA</p>
                  <p className="truncate">{activeAiAsset.prompt}</p>
                  <p>
                    {styleLabel(activeAiAsset.style)} ·{" "}
                    {aspectRatioLabel(activeAiAsset.aspectRatio)} · {activeAiAsset.width} ×{" "}
                    {activeAiAsset.height} px
                  </p>
                  <p className="mt-1 text-ink-muted">
                    {activeAiAsset.provider} · {activeAiAsset.model} · costo{" "}
                    {activeAiAsset.costUsd.toFixed(4)} USD
                  </p>
                </div>
              </div>
            </div>
          ) : background.kind === "ai" ? (
            <p className="mt-3 text-xs text-ink-muted">
              Fondo IA de ejemplo sin imagen asociada; se muestra el respaldo visual.
            </p>
          ) : null}

          <p className="mt-3 text-xs text-ink-muted">
            Divulgación: los fondos generados por IA se etiquetan en el lienzo y en la composición.
            La imagen no se persiste en el servidor.
          </p>
        </div>
      ) : null}

      <div className="mt-5 border-t border-line pt-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Ajustar encuadre</h2>
          <Button
            variant="ghost"
            size="compact"
            className="min-h-11"
            data-action="reset-transform"
            aria-keyshortcuts="Alt+R"
            onClick={() => transformChange(resetTransform(geometry))}
          >
            Restablecer
          </Button>
        </div>

        <div className="mt-2 space-y-3">
          <RangeField
            id="scale-range"
            label="Escala"
            value={Math.round(transform.scale * 100)}
            display={`${Math.round(transform.scale * 100)} %`}
            min={25}
            max={300}
            onChange={(value) =>
              transformChange(setTransformScale(transform, value / 100, geometry))
            }
          />
          <RangeField
            id="x-range"
            label="Horizontal"
            value={Math.round(transform.x * 100)}
            display={`${Math.round(transform.x * 100)} %`}
            min={-100}
            max={100}
            onChange={(value) =>
              transformChange(setTransformOffset(transform, value / 100, transform.y, geometry))
            }
          />
          <RangeField
            id="y-range"
            label="Vertical"
            value={Math.round(transform.y * 100)}
            display={`${Math.round(transform.y * 100)} %`}
            min={-100}
            max={100}
            onChange={(value) =>
              transformChange(setTransformOffset(transform, transform.x, value / 100, geometry))
            }
          />
          <RangeField
            id="rotation-range"
            label="Rotación"
            value={Math.round(transform.rotation)}
            display={`${Math.round(transform.rotation)}°`}
            min={-180}
            max={180}
            onChange={(value) => transformChange(rotateTransform(transform, value, geometry))}
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="compact"
            className="min-h-11 flex-1"
            onClick={() => transformChange(centerTransform(transform, geometry))}
          >
            Centrar
          </Button>
          <Button
            variant="secondary"
            size="compact"
            className="min-h-11 flex-1"
            onClick={() => transformChange(fitTransform(transform, geometry))}
          >
            Ajustar
          </Button>
          <Button
            variant="secondary"
            size="compact"
            className="min-h-11 flex-1"
            onClick={() => transformChange(coverTransform(transform, geometry))}
          >
            Cubrir lienzo
          </Button>
        </div>
        <Button
          variant="secondary"
          size="compact"
          block
          className="mt-2 min-h-11"
          aria-pressed={transform.flipX}
          onClick={() => transformChange(toggleFlipX(transform, geometry))}
        >
          Voltear horizontal
        </Button>

        <div className="mt-3 flex gap-2">
          <Button
            variant="secondary"
            size="compact"
            className="min-h-11 flex-1"
            disabled={!undoAvailable}
            aria-keyshortcuts="Control+Z Meta+Z"
            onClick={() => dispatch({ type: "undo" })}
          >
            Deshacer
          </Button>
          <Button
            variant="secondary"
            size="compact"
            className="min-h-11 flex-1"
            disabled={!redoAvailable}
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
            onClick={() => dispatch({ type: "redo" })}
          >
            Rehacer
          </Button>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          Atajos: Ctrl/Cmd+Z deshacer · Ctrl/Cmd+Shift+Z o Ctrl/Cmd+Y rehacer · Alt+R restablecer
          encuadre · Ctrl/Cmd+E descargar · Escape cerrar.
        </p>
      </div>

      {!aiEnabled ? (
        <p className="mt-3 text-xs text-ink-muted">
          Fondo con IA desactivado por el flag <code>aiBackgrounds</code>.
        </p>
      ) : null}
    </div>
  );
}

function aiFailureTitle(failure: AiBackgroundApiFailure): string {
  switch (failure.code) {
    case "CONSENT_REQUIRED":
      return "Falta tu consentimiento";
    case "PROMPT_REJECTED":
      return "El prompt no cumple las normas";
    case "RATE_LIMITED":
      return "Demasiados intentos";
    case "BUDGET_EXCEEDED":
      return "Límite de uso alcanzado";
    case "INFERENCE_TIMEOUT":
      return "La generación tardó demasiado";
    case "FEATURE_DISABLED":
      return "Función no disponible";
    case "INVALID_OUTPUT":
    case "PROVIDER_ERROR":
    case "MODEL_UNAVAILABLE":
    case "RESOURCE_EXHAUSTED":
      return "El generador no está disponible";
    default:
      return "No pudimos generar el fondo";
  }
}

function RangeField({
  id,
  label,
  value,
  display,
  min,
  max,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly display: string;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="tabular-nums">
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-valuetext={display}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1 h-11 w-full cursor-pointer accent-[var(--color-action)]"
      />
    </div>
  );
}

function BackgroundButton({
  label,
  selected,
  onClick,
  presentation,
}: {
  readonly label: string;
  readonly selected: boolean;
  readonly onClick: () => void;
  readonly presentation: { readonly className?: string; readonly style: CSSProperties };
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-h-14 cursor-pointer flex-col items-start gap-1 rounded-[var(--radius-sm)] border p-1.5 text-left text-xs font-medium text-ink-secondary transition-colors ${
        selected
          ? "border-link ring-2 ring-[var(--color-focus)]"
          : "border-line hover:border-line-strong"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-7 w-full rounded-[4px] border border-line ${presentation.className ?? ""}`}
        style={presentation.style}
      />
      <span className="flex w-full items-center justify-between gap-1 px-0.5">
        {label}
        {selected ? <span aria-hidden="true">✓</span> : null}
      </span>
    </button>
  );
}
