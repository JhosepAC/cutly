"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import {
  backgroundCss,
  colorBackgrounds,
  gradientPreviewStyle,
} from "@/components/workspace/background-presentation";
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

type TabId = "color" | "gradient" | "library" | "upload" | "ai";

export interface BackgroundEditorProps {
  readonly image: SourceImage;
  readonly background: Background;
  readonly transform: Transform;
  readonly history: HistoryState<CompositionDoc>;
  readonly limits: ImageLimits;
  readonly aiEnabled: boolean;
  readonly uploadedBackgrounds?: Readonly<Record<string, UploadedBackgroundAsset>>;
  readonly dispatch: (event: WorkspaceEvent) => void;
  readonly notify: (message: string) => void;
  readonly onUploadBackground: (input: UploadedBackgroundInput) => void;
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

export function BackgroundEditor({
  image,
  background,
  transform,
  history,
  limits,
  aiEnabled,
  uploadedBackgrounds = {},
  dispatch,
  notify,
  onUploadBackground,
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
  const hexHintId = useId();
  const uploadErrorTitleId = useId();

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

  const transformChange = (next: Transform): void => {
    dispatch({ type: "set_transform", transform: next });
  };

  const hexValid = normalizeHex(hexInput) !== null;
  const undoAvailable = canUndo(history);
  const redoAvailable = canRedo(history);
  const uploadAsset = displayedUploadId ? uploadedBackgrounds[displayedUploadId] : undefined;
  const selectedLibraryItem = selectedLibraryId ? getLibraryItem(selectedLibraryId) : undefined;
  const activeGradient = displayedGradient;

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

        <fieldset className="mt-4">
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
                  <label className="flex min-h-11 flex-1 items-center gap-2 text-xs text-ink-secondary">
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
            Fondo generado por IA (experimental). El proveedor real llega en F11; por ahora puedes
            aplicar un ejemplo descriptivo.
          </p>
          <Button
            className="mt-3 min-h-11"
            variant="secondary"
            block
            onClick={() =>
              selectBackground(
                {
                  kind: "ai",
                  prompt: "Estudio minimalista con luz cálida y sombras suaves",
                },
                "Fondo aplicado: IA.",
              )
            }
          >
            Usar fondo IA de ejemplo
          </Button>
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
            aria-keyshortcuts="Control+Z"
            onClick={() => dispatch({ type: "undo" })}
          >
            Deshacer
          </Button>
          <Button
            variant="secondary"
            size="compact"
            className="min-h-11 flex-1"
            disabled={!redoAvailable}
            aria-keyshortcuts="Control+Shift+Z"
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
