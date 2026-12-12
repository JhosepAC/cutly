/* ==========================================================================
   Cutly — Prototipo F04
   Máquina de estados, interacciones y comprobaciones de teclado.
   Sin dependencias. Los datos de imagen son de demostración.
   ========================================================================== */

(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

  const dom = {
    html: document.documentElement,
    main: $("#main"),
    landing: $("#screen-landing"),
    workspaceScreen: $("#screen-workspace"),
    marketingHeader: $("#marketing-header"),
    appHeader: $("#app-header"),
    appExport: $("#app-export"),
    heroTitle: $("#hero-title"),
    workspaceHeading: $("#workspace-heading"),
    dropzone: $("#dropzone"),
    fileInput: $("#file-input"),
    landingError: $("#landing-error"),
    landingErrorTitle: $("#landing-error-title"),
    landingErrorText: $("#landing-error-text"),
    stateJump: $("#state-jump"),
    aiFlag: $("#ai-flag"),
    protoReset: $("#proto-reset"),
    workspace: $("#workspace"),
    stage: $("#stage"),
    stageComposed: $(".stage-composed"),
    artBg: $("#art-bg"),
    artSubject: $("#art-subject"),
    stageStatusText: $("#stage-status-text"),
    stageCaptionText: $("#stage-caption-text"),
    stageList: $("#stage-list"),
    stageOverlay: $("#stage-overlay"),
    offlineBanner: $("#offline-banner"),
    panel: $("#controls-panel"),
    sheetBackdrop: $("#sheet-backdrop"),
    mobileBar: $("#mobile-bar"),
    mobilePrimary: $("#mobile-primary"),
    mobilePrimaryIcon: $("#mobile-primary-icon"),
    mobilePrimaryLabel: $("#mobile-primary-label"),
    mobileControls: $("#mobile-controls"),
    mobileCompare: $("#mobile-compare"),
    compareBtn: $("#compare-btn"),
    compareRange: $("#compare-range"),
    compareOverlay: $("#compare-overlay"),
    compareLabels: $("#compare-labels"),
    rateCountdown: $("#rate-countdown"),
    rateCountdownPanel: $("#rate-countdown-panel"),
    rateRetry: $("#rate-retry"),
    fileName: $("#file-name"),
    fileDetails: $("#file-details"),
    hexInput: $("#hex-input"),
    hexPicker: $("#hex-picker"),
    hexHint: $("#hex-hint"),
    scaleRange: $("#scale-range"),
    xRange: $("#x-range"),
    yRange: $("#y-range"),
    scaleOutput: $("#scale-output"),
    xOutput: $("#x-output"),
    yOutput: $("#y-output"),
    undoBtn: $("#undo-btn"),
    redoBtn: $("#redo-btn"),
    aiPrompt: $("#ai-prompt"),
    aiCounter: $("#ai-counter"),
    aiError: $("#ai-error"),
    bgInput: $("#bg-input"),
    bgError: $("#bg-error"),
    aiDisclosure: $("#ai-disclosure"),
    tabAi: $("#tab-ai"),
    exportDialog: $("#export-dialog"),
    exportForm: $("#export-form"),
    exportProgress: $("#export-progress"),
    exportActions: $("#export-actions"),
    exportDimensions: $("#export-dimensions"),
    exportWeight: $("#export-weight"),
    exportAlpha: $("#export-alpha"),
    qualityField: $("#quality-field"),
    qualityRange: $("#quality-range"),
    qualityOutput: $("#quality-output"),
    unsavedDialog: $("#unsaved-dialog"),
    privacyDialog: $("#privacy-dialog"),
    toastRegion: $("#toast-region"),
    liveRegion: $("#live-region"),
  };

  const STAGE_LABELS = [
    "Comprobando imagen",
    "Subiendo la copia",
    "Quitando el fondo",
    "Refinando bordes",
    "Listo",
  ];

  const STATUS = {
    ready: "Lista para recortar",
    validating: "Comprobando imagen",
    processing: "Quitando el fondo",
    "processing-long": "Sigue trabajando",
    result: "Resultado listo",
    editor: "Editando el fondo",
    compare: "Comparando antes / después",
    exporting: "Preparando la descarga",
    exported: "Descargado",
    error: "Error de procesamiento",
    "rate-limit": "Límite temporal",
    offline: "Sin conexión",
    ai: "Fondo generado por IA",
  };

  const ANNOUNCEMENTS = {
    ready: "Imagen lista para recortar.",
    validating: "Comprobando la imagen.",
    processing: "Quitando el fondo. Etapa 3 de 5.",
    "processing-long": "El recorte está tardando más de lo habitual. Puedes esperar o cancelar.",
    result: "Listo. El fondo está eliminado.",
    editor: "Editor de fondo. Elige un color, un degradado o una imagen.",
    compare: "Comparación antes y después. Usa las flechas para mover el tirador.",
    exporting: "Preparando la descarga.",
    exported: "Archivo descargado. El editor sigue disponible.",
    error: "No se pudo completar el recorte. Puedes reintentar o cambiar de imagen.",
    "rate-limit": "Has alcanzado el límite temporal. Espera antes de reintentar.",
    offline: "Sin conexión. Puedes seguir editando y exportar el resultado actual.",
    ai: "Fondo generado por IA. Revisa el resultado antes de descargar.",
  };

  const DEFAULT_FILE = {
    name: "retrato-estudio.jpg",
    details: "2048 × 2560 px · 3,4 MB · JPG",
  };

  const state = {
    screen: "landing",
    workspace: "ready",
    stage: "original",
    theme: "light",
    aiFlag: true,
    aiGenerated: false,
    bg: { type: "none", value: "transparent", name: "Sin fondo" },
    bgApplied: false,
    transform: { scale: 100, x: 0, y: 0 },
    history: [],
    future: [],
    edited: false,
    exported: false,
    compareReturn: "editor",
    currentTab: "tab-color",
    file: { ...DEFAULT_FILE },
    sheetOpen: false,
    sheetTrigger: null,
    transformBefore: null,
    hexBefore: null,
    processingStep: 2,
    rateRemaining: 0,
    rateInterval: null,
    exportBusy: false,
    exportFormat: "png",
    exportSize: "original",
    quality: 90,
    exportTimer: null,
    objectUrls: [],
    dialogTrigger: null,
  };

  const timers = new Set();

  /* ==========================================================================
     Utilidades
     ========================================================================== */

  function later(fn, ms = 0) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function clearTimers() {
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
    if (state.exportTimer) {
      window.clearTimeout(state.exportTimer);
      state.exportTimer = null;
    }
    stopRateCountdown();
  }

  function announce(message) {
    if (!message) return;
    dom.liveRegion.textContent = "";
    window.setTimeout(() => {
      dom.liveRegion.textContent = message;
    }, 60);
  }

  function toast(message, tone = "success") {
    const node = document.createElement("div");
    node.className = "toast";
    node.dataset.tone = tone;
    const icon = tone === "error" ? "alert" : tone === "info" ? "sparkle" : "check";
    node.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#icon-${icon}"></use></svg><span></span>`;
    node.querySelector("span").textContent = message;
    dom.toastRegion.append(node);
    window.setTimeout(() => node.remove(), 5600);
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 0) return "—";
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1).replace(".", ",")} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function formatTime(totalSeconds) {
    const safe = Math.max(0, totalSeconds);
    const minutes = Math.floor(safe / 60);
    const seconds = safe % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function typeLabel(type) {
    if (type === "image/jpeg") return "JPG";
    if (type === "image/png") return "PNG";
    if (type === "image/webp") return "WebP";
    return "imagen";
  }

  function normalizeHex(value) {
    const raw = String(value || "").trim();
    const match = raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!match) return null;
    const hex = match[1];
    if (hex.length === 3) {
      return `#${hex
        .split("")
        .map((char) => char + char)
        .join("")
        .toLowerCase()}`;
    }
    return `#${hex.toLowerCase()}`;
  }

  function snapshot() {
    return {
      bg: { ...state.bg },
      bgApplied: state.bgApplied,
      transform: { ...state.transform },
      aiGenerated: state.aiGenerated,
    };
  }

  function isMobile() {
    return window.matchMedia("(max-width: 1023px)").matches;
  }

  function isFocusable(element) {
    return (
      element &&
      !element.hidden &&
      !element.disabled &&
      element.getAttribute("aria-hidden") !== "true" &&
      element.offsetParent !== null
    );
  }

  function focusHeading(element) {
    if (!element) return;
    element.setAttribute("tabindex", "-1");
    element.focus({ preventScroll: false });
  }

  /* ==========================================================================
     Tema
     ========================================================================== */

  function storedTheme() {
    try {
      return window.localStorage.getItem("cutly-theme");
    } catch {
      return null;
    }
  }

  function initialTheme() {
    return (
      storedTheme() ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    );
  }

  function applyTheme(theme, { persist = false } = {}) {
    state.theme = theme === "dark" ? "dark" : "light";
    dom.html.dataset.theme = state.theme;
    if (persist) {
      try {
        window.localStorage.setItem("cutly-theme", state.theme);
      } catch {
        /* localStorage puede no estar disponible; la preferencia es opcional. */
      }
    }
    $$(".theme-toggle").forEach((button) => {
      const isDark = state.theme === "dark";
      button.setAttribute("aria-pressed", String(isDark));
      button.setAttribute("aria-label", isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
      const use = button.querySelector("use");
      if (use) use.setAttribute("href", isDark ? "#icon-sun" : "#icon-moon");
    });
  }

  /* ==========================================================================
     Pantallas y estados
     ========================================================================== */

  function showScreen(screen) {
    const landing = screen === "landing";
    state.screen = screen;
    dom.landing.hidden = !landing;
    dom.workspaceScreen.hidden = landing;
    dom.marketingHeader.hidden = !landing;
    dom.appHeader.hidden = landing;
    document.body.dataset.view = screen;
    if (!landing) window.scrollTo(0, 0);
  }

  function stageFor(name) {
    if (name === "ready") return "original";
    if (name === "validating") return "skeleton";
    if (["processing", "processing-long", "error", "rate-limit"].includes(name)) {
      return "original";
    }
    return "composed";
  }

  function visibilityState(name) {
    if (name === "ai") return "editor";
    if (name === "offline") return "result";
    if (name === "exporting") return "editor";
    return name;
  }

  function setWorkspaceState(name, { jump = name, announceState = false, focus = false } = {}) {
    clearTimers();
    state.workspace = name;
    state.stage = stageFor(name);
    dom.workspace.dataset.state = name;
    dom.workspace.dataset.stage = state.stage;

    const visible = visibilityState(name);
    $$("[data-show]").forEach((element) => {
      const list = (element.dataset.show || "").split(/\s+/).filter(Boolean);
      element.hidden = !list.includes(visible) && !list.includes(name);
    });
    $$("[data-stage-show]").forEach((element) => {
      element.hidden = element.dataset.stageShow !== state.stage;
    });

    if (name === "processing" || name === "processing-long") {
      updateStageList(state.processingStep);
    }

    updateStageBackground();
    updateCompareUI();
    updateStatus();
    updateMobilePrimary();
    updateAiDisclosure();
    dom.workspace.setAttribute(
      "aria-busy",
      String(["validating", "processing", "processing-long", "exporting"].includes(name)),
    );
    if (dom.stateJump.querySelector(`option[value="${jump}"]`)) {
      dom.stateJump.value = jump;
    }
    if (name === "rate-limit") startRateCountdown(119);
    if (name === "exporting") openExport({ progress: true });
    if (announceState) announce(ANNOUNCEMENTS[name] || STATUS[name] || "");
    if (focus && name !== "invalid" && name !== "privacy") focusForState(name);
  }

  function updateStageBackground() {
    const checker =
      !state.bgApplied ||
      state.workspace === "result" ||
      (state.workspace === "offline" && !state.edited) ||
      (state.workspace === "compare" && state.compareReturn === "result" && !state.edited);

    if (checker) {
      dom.artBg.className = "art-bg is-checker";
      dom.artBg.removeAttribute("style");
      return;
    }
    applyBackgroundStyles();
  }

  function applyBackgroundStyles() {
    dom.artBg.className = "art-bg";
    dom.artBg.removeAttribute("style");
    dom.artBg.style.background = "";
    if (state.bg.type === "color") {
      dom.artBg.style.backgroundColor = state.bg.value;
    } else if (state.bg.type === "class") {
      dom.artBg.classList.add(`bg-${state.bg.value}`);
    } else if (state.bg.type === "image") {
      dom.artBg.style.backgroundImage = `url("${state.bg.value}")`;
      dom.artBg.style.backgroundSize = "cover";
      dom.artBg.style.backgroundPosition = "center";
    }
  }

  function updateCompareUI() {
    const comparing = state.workspace === "compare";
    dom.stageComposed.classList.toggle("is-comparing", comparing);
    dom.compareOverlay.hidden = !comparing;
    dom.compareLabels.hidden = !comparing;
    if (comparing) updateCompare(Number(dom.compareRange.value));
  }

  function updateCompare(value) {
    const safe = clamp(Number(value) || 0, 0, 100);
    dom.compareOverlay.style.clipPath = `inset(0 ${100 - safe}% 0 0)`;
    dom.compareOverlay.style.setProperty("--compare", `${safe}%`);
    dom.compareRange.setAttribute("aria-valuetext", `${safe} %`);
  }

  function updateStageList(current) {
    const items = $$("li", dom.stageList);
    items.forEach((item, index) => {
      item.classList.toggle("is-done", index < current);
      item.classList.toggle("is-current", index === current);
    });
  }

  function statusCaption(name) {
    if (name === "ready") return `${state.file.name} · ${state.file.details}`;
    if (name === "validating") return "Comprobando formato, peso y dimensiones…";
    if (name === "processing") return `${STAGE_LABELS[state.processingStep]} · ${state.file.name}`;
    if (name === "processing-long") return "El proceso sigue en curso · no cierres la pestaña";
    if (name === "result") return "Resultado · 2048 × 2560 px · PNG con transparencia";
    if (name === "editor") return `Composición · ${state.bg.name}`;
    if (name === "compare") return "Antes / Después · usa las flechas del teclado";
    if (name === "exported") return `${state.file.name} · descargado`;
    if (name === "error") return "La imagen original sigue en memoria";
    if (name === "rate-limit") return "Espera unos minutos o cambia de imagen";
    if (name === "offline") return "Modo sin conexión · el resultado sigue disponible";
    if (name === "ai") return "Fondo generado por IA · revisa el resultado";
    if (name === "exporting") return "Preparando la descarga…";
    return "";
  }

  function updateStatus() {
    const name = state.workspace;
    dom.stageStatusText.textContent = STATUS[name] || "";
    dom.stageCaptionText.textContent = statusCaption(name);

    const canCompare = ["result", "editor", "compare", "exported", "ai", "offline"].includes(name);
    dom.compareBtn.disabled = !canCompare;
    dom.mobileCompare.disabled = !canCompare;

    dom.appExport.hidden = !canExport(name);
  }

  function canExport(name) {
    return ["result", "editor", "compare", "exported", "ai", "offline", "exporting"].includes(name);
  }

  function updateMobilePrimary() {
    const configs = {
      ready: { action: "process", label: "Quitar fondo", icon: "sparkle" },
      validating: { action: "process", label: "Comprobando…", icon: "sparkle", disabled: true },
      processing: { action: "cancel-process", label: "Cancelar", icon: "close" },
      "processing-long": { action: "cancel-process", label: "Cancelar", icon: "close" },
      result: { action: "edit-bg", label: "Editar fondo", icon: "image" },
      editor: { action: "open-export", label: "Descargar", icon: "download" },
      ai: { action: "open-export", label: "Descargar", icon: "download" },
      compare: { action: "exit-compare", label: "Volver", icon: "compare" },
      exported: { action: "open-export", label: "Descargar", icon: "download" },
      error: { action: "retry", label: "Reintentar", icon: "retry" },
      "rate-limit": { action: "change-image", label: "Cambiar imagen", icon: "image" },
      offline: { action: "retry", label: "Reintentar", icon: "retry" },
      exporting: { action: "open-export", label: "Preparando…", icon: "download", disabled: true },
    };
    const config = configs[state.workspace] || configs.ready;
    dom.mobilePrimary.dataset.action = config.action;
    dom.mobilePrimaryLabel.textContent = config.label;
    dom.mobilePrimary.disabled = Boolean(config.disabled);
    const use = dom.mobilePrimaryIcon.querySelector("use");
    if (use) use.setAttribute("href", `#icon-${config.icon}`);
    dom.mobileControls.disabled = [
      "validating",
      "processing",
      "processing-long",
      "exporting",
    ].includes(state.workspace);
  }

  function updateAiDisclosure() {
    const visible =
      state.aiGenerated &&
      ["editor", "ai", "compare", "exported", "exporting", "offline"].includes(state.workspace);
    dom.aiDisclosure.hidden = !visible;
  }

  function focusForState(name) {
    if (state.sheetOpen) {
      const tab = document.getElementById(state.currentTab);
      if (tab && !tab.hidden) tab.focus();
      return;
    }
    if (dom.exportDialog.open || dom.unsavedDialog.open || dom.privacyDialog.open) return;
    if (state.screen === "landing") {
      focusHeading(dom.heroTitle);
    } else {
      focusHeading(dom.workspaceHeading);
    }
  }

  function showState(name, { focus = true } = {}) {
    closeAllDialogs();
    closeSheet(false);
    clearTimers();
    stopRateCountdown();
    dom.offlineBanner.hidden = true;
    state.edited = false;
    state.exported = false;
    state.aiGenerated = false;
    state.bgApplied = false;
    state.bg = { type: "none", value: "transparent", name: "Sin fondo" };
    state.transform = { scale: 100, x: 0, y: 0 };
    state.history = [];
    state.future = [];
    state.compareReturn = "editor";
    state.processingStep = 2;
    state.currentTab = "tab-color";
    syncBackgroundControls();
    applyTransform(true);
    updateUndoButtons();
    hideAiError();
    hideBgError();

    if (name === "landing") {
      showScreen("landing");
      dom.landingError.hidden = true;
      dom.dropzone.classList.remove("is-error");
    } else if (name === "invalid") {
      showScreen("landing");
      showInvalid("format");
    } else if (name === "privacy") {
      showScreen("landing");
      openPrivacy();
    } else if (name === "unsaved") {
      showScreen("workspace");
      state.edited = true;
      setWorkspaceState("editor", { jump: "unsaved" });
      openUnsaved();
    } else if (name === "exporting") {
      showScreen("workspace");
      state.bgApplied = true;
      state.bg = { type: "color", value: "#c6f24e", name: "Lima" };
      syncBackgroundControls();
      setWorkspaceState("exporting", { jump: "exporting" });
    } else if (name === "offline") {
      showScreen("workspace");
      dom.offlineBanner.hidden = false;
      setWorkspaceState("result", { jump: "offline" });
    } else if (name === "ai") {
      setAiFlag(true, { silent: true });
      showScreen("workspace");
      state.aiGenerated = true;
      state.bgApplied = true;
      state.bg = { type: "class", value: "ai-generated", name: "Fondo IA" };
      syncBackgroundControls();
      setWorkspaceState("ai", { jump: "ai" });
      activateTab("tab-ai");
    } else if (name === "compare") {
      showScreen("workspace");
      state.compareReturn = "result";
      setWorkspaceState("compare", { jump: "compare" });
    } else {
      showScreen("workspace");
      if (name === "exported") {
        state.exported = true;
        state.bgApplied = true;
        state.bg = { type: "color", value: "#c6f24e", name: "Lima" };
        syncBackgroundControls();
      }
      if (name === "editor") {
        state.currentTab = "tab-color";
        activateTab("tab-color");
      }
      setWorkspaceState(name, { jump: name });
    }

    dom.stateJump.value = name;

    if (isMobile() && ["editor", "ai"].includes(name)) {
      openSheet(name === "ai" ? "tab-ai" : state.currentTab);
    } else if (isMobile() && name === "compare") {
      openSheet();
    }

    if (focus && name !== "invalid" && name !== "privacy") focusForState(name);
  }

  /* ==========================================================================
     Errores de archivo
     ========================================================================== */

  function showInvalid(reason) {
    const messages = {
      format: {
        title: "No podemos leer este archivo.",
        text: "Prueba con JPG, PNG o WebP. Si el archivo está dañado, usa otra copia.",
      },
      size: {
        title: "Esta imagen supera los 15 MB.",
        text: "Prueba con una versión más liviana. También puedes reducirla antes de subirla.",
      },
      generic: {
        title: "No pudimos abrir la imagen.",
        text: "Comprueba que el archivo no esté dañado y que sea JPG, PNG o WebP.",
      },
    };
    const message = messages[reason] || messages.generic;
    dom.landingErrorTitle.textContent = message.title;
    dom.landingErrorText.textContent = message.text;
    dom.landingError.hidden = false;
    dom.dropzone.classList.add("is-error");
    showScreen("landing");
    dom.stateJump.value = "invalid";
    announce(`${message.title} ${message.text}`);
    dom.landingError.querySelector("button")?.focus();
  }

  function hideLandingError() {
    dom.landingError.hidden = true;
    dom.dropzone.classList.remove("is-error");
  }

  /* ==========================================================================
     Carga de archivo
     ========================================================================== */

  function chooseFile() {
    dom.fileInput.click();
  }

  function handleFile(file) {
    if (!file) return;
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      showInvalid("format");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showInvalid("size");
      return;
    }

    hideLandingError();
    state.file = {
      name: file.name || "imagen",
      details: `${formatBytes(file.size)} · ${typeLabel(file.type)}`,
    };
    updateFileCard();

    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      state.file.details = `${image.naturalWidth} × ${image.naturalHeight} px · ${formatBytes(
        file.size,
      )} · ${typeLabel(file.type)}`;
      updateFileCard();
      URL.revokeObjectURL(url);
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;

    showScreen("workspace");
    setWorkspaceState("validating", { jump: "validating" });
    announce("Validando la imagen. Comprobando formato y dimensiones.");

    later(() => {
      setWorkspaceState("ready", { jump: "ready" });
      announce("Imagen lista. Pulsa Quitar fondo para continuar.");
      toast("Imagen lista. Ya puedes quitar el fondo.", "info");
      if (isMobile()) {
        dom.mobilePrimary.focus();
      } else {
        const next = $('[data-show~="ready"] .btn-primary', dom.panel);
        next?.focus();
      }
    }, 900);
  }

  function updateFileCard() {
    dom.fileName.textContent = state.file.name;
    dom.fileDetails.textContent = state.file.details;
    dom.stageCaptionText.textContent = `${state.file.name} · ${state.file.details}`;
  }

  /* ==========================================================================
     Procesamiento
     ========================================================================== */

  function startProcessing() {
    clearTimers();
    closeSheet(false);
    showScreen("workspace");
    state.edited = false;
    state.exported = false;
    state.aiGenerated = false;
    state.bgApplied = false;
    state.bg = { type: "none", value: "transparent", name: "Sin fondo" };
    state.processingStep = 2;
    syncBackgroundControls();
    setWorkspaceState("processing", { jump: "processing", announceState: true });
    updateStageList(2);
    later(() => advanceProcessing(3), 1100);
    later(() => advanceProcessing(4), 2200);
    later(finishProcessing, 3400);
  }

  function advanceProcessing(index) {
    if (state.workspace !== "processing") return;
    state.processingStep = index;
    updateStageList(index);
    announce(`${STAGE_LABELS[index]}.`);
    dom.stageCaptionText.textContent = `${STAGE_LABELS[index]} · ${state.file.name}`;
  }

  function finishProcessing() {
    if (state.workspace !== "processing") return;
    state.edited = false;
    state.exported = false;
    state.aiGenerated = false;
    state.bgApplied = false;
    state.bg = { type: "none", value: "transparent", name: "Sin fondo" };
    setWorkspaceState("result", { jump: "result", announceState: true, focus: true });
    toast("Listo. Elige un fondo o descarga el PNG.", "success");
  }

  function cancelProcessing() {
    clearTimers();
    setWorkspaceState("ready", { jump: "ready", announceState: true });
    toast("Procesamiento cancelado. Tu imagen sigue aquí.", "info");
  }

  function retryProcessing() {
    if (state.workspace === "rate-limit") {
      if (state.rateRemaining > 0) {
        toast(`Espera ${formatTime(state.rateRemaining)} antes de reintentar.`, "info");
        announce(`Aún debes esperar ${formatTime(state.rateRemaining)}.`);
        return;
      }
      startProcessing();
      return;
    }
    if (state.workspace === "offline") {
      dom.offlineBanner.hidden = true;
      setWorkspaceState("result", { jump: "result", announceState: true, focus: true });
      toast("Conexión restablecida. El resultado sigue disponible.", "success");
      return;
    }
    startProcessing();
  }

  /* ==========================================================================
     Comparación
     ========================================================================== */

  function enterCompare() {
    const returnState = state.workspace === "result" ? "result" : "editor";
    if (!["result", "editor", "compare", "exported", "ai", "offline"].includes(state.workspace)) {
      toast("Primero quita el fondo para comparar la imagen.", "info");
      return;
    }
    if (state.workspace === "compare") return;
    state.compareReturn = returnState;
    setWorkspaceState("compare", { jump: "compare", announceState: true });
    if (isMobile()) openSheet();
    window.requestAnimationFrame(() => dom.compareRange.focus());
  }

  function exitCompare() {
    const returnState = state.compareReturn || "editor";
    setWorkspaceState(returnState, {
      jump: returnState,
      announceState: true,
    });
    if (isMobile() && returnState === "editor") {
      openSheet(state.currentTab);
    } else if (isMobile()) {
      closeSheet(false);
    }
    focusForState(returnState);
  }

  /* ==========================================================================
     Fondo: color, degradado, biblioteca, imagen propia e IA
     ========================================================================== */

  function syncBackgroundControls() {
    $$(
      'input[name="bg-color"], input[name="bg-gradient"], input[name="bg-library"]',
      dom.panel,
    ).forEach((input) => {
      input.checked = false;
    });

    if (state.bg.type === "none") {
      const transparent = $('input[name="bg-color"][value="transparent"]', dom.panel);
      if (transparent) transparent.checked = true;
      return;
    }

    if (state.bg.type === "color") {
      const match = $$('input[name="bg-color"]', dom.panel).find(
        (input) => input.value.toLowerCase() === state.bg.value.toLowerCase(),
      );
      if (match) match.checked = true;
      dom.hexInput.value = state.bg.value.toUpperCase();
      dom.hexPicker.value = state.bg.value;
      return;
    }

    if (state.bg.type === "class") {
      const match = $(`input[data-bg="${state.bg.value}"]`, dom.panel);
      if (match) match.checked = true;
    }
  }

  function setColor(value, { record = true, name = "Personalizado" } = {}) {
    const before = record ? snapshot() : null;
    state.bg = { type: "color", value, name };
    state.bgApplied = true;
    state.aiGenerated = false;
    $$('input[name="bg-color"]', dom.panel).forEach((input) => {
      input.checked = input.value.toLowerCase() === value.toLowerCase();
    });
    applyBackgroundStyles();
    updateAiDisclosure();
    if (record && before) recordHistory(before);
  }

  function setBackgroundClass(value, name) {
    const before = snapshot();
    state.bg = { type: "class", value, name };
    state.bgApplied = true;
    state.aiGenerated = value === "ai-generated";
    applyBackgroundStyles();
    updateAiDisclosure();
    recordHistory(before);
  }

  function recordHistory(before) {
    if (!before) return;
    state.history.push(before);
    if (state.history.length > 20) state.history.shift();
    state.future = [];
    state.edited = true;
    state.exported = false;
    updateUndoButtons();
  }

  function restoreSnapshot(snap) {
    state.bg = { ...snap.bg };
    state.bgApplied = snap.bgApplied;
    state.transform = { ...snap.transform };
    state.aiGenerated = snap.aiGenerated;
    syncBackgroundControls();
    applyTransform(true);
    updateStageBackground();
    updateAiDisclosure();
    state.edited = true;
    state.exported = false;
  }

  function undo() {
    if (!state.history.length) return;
    const current = snapshot();
    const previous = state.history.pop();
    state.future.push(current);
    restoreSnapshot(previous);
    updateUndoButtons();
    announce("Cambio deshecho.");
  }

  function redo() {
    if (!state.future.length) return;
    const current = snapshot();
    const next = state.future.pop();
    state.history.push(current);
    restoreSnapshot(next);
    updateUndoButtons();
    announce("Cambio rehecho.");
  }

  function updateUndoButtons() {
    dom.undoBtn.disabled = state.history.length === 0;
    dom.redoBtn.disabled = state.future.length === 0;
  }

  function applyTransform(syncInputs = false) {
    const { scale, x, y } = state.transform;
    dom.artSubject.style.setProperty("--subject-scale", String(scale / 100));
    dom.artSubject.style.setProperty("--subject-x", `${x * 0.35}%`);
    dom.artSubject.style.setProperty("--subject-y", `${y * 0.35}%`);
    dom.scaleOutput.textContent = `${scale}%`;
    dom.xOutput.textContent = x > 0 ? `+${x}` : String(x);
    dom.yOutput.textContent = y > 0 ? `+${y}` : String(y);
    if (syncInputs) {
      dom.scaleRange.value = String(scale);
      dom.xRange.value = String(x);
      dom.yRange.value = String(y);
    }
  }

  function setTransform(next, { record = true } = {}) {
    const before = record ? snapshot() : null;
    state.transform = {
      scale: clamp(Number(next.scale ?? state.transform.scale), 60, 150),
      x: clamp(Number(next.x ?? state.transform.x), -40, 40),
      y: clamp(Number(next.y ?? state.transform.y), -40, 40),
    };
    applyTransform();
    if (record && before) recordHistory(before);
  }

  function captureTransformBefore() {
    if (!state.transformBefore) state.transformBefore = snapshot();
  }

  function commitTransform() {
    if (!state.transformBefore) return;
    const before = state.transformBefore;
    state.transformBefore = null;
    if (
      before.transform.scale !== state.transform.scale ||
      before.transform.x !== state.transform.x ||
      before.transform.y !== state.transform.y
    ) {
      recordHistory(before);
    }
  }

  function generateAiBackground() {
    const prompt = dom.aiPrompt.value.trim();
    if (prompt.length < 3) {
      showAiError("Describe el fondo con unas palabras antes de generar.");
      return;
    }
    if (/violencia|sangre|arma|desnudo|menor/i.test(prompt)) {
      showAiError("No podemos generar ese fondo. Prueba con otra descripción.");
      return;
    }

    hideAiError();
    const button = $('[data-action="generate-ai"]', dom.panel);
    if (!button) return;
    const original = button.innerHTML;
    const before = snapshot();
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Generando…";
    announce("Generando un fondo con IA. Esto puede tardar unos segundos.");

    later(() => {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.innerHTML = original;
      state.bg = { type: "class", value: "ai-generated", name: "Fondo IA" };
      state.bgApplied = true;
      state.aiGenerated = true;
      $$(
        'input[name="bg-color"], input[name="bg-gradient"], input[name="bg-library"]',
        dom.panel,
      ).forEach((input) => {
        input.checked = false;
      });
      applyBackgroundStyles();
      updateAiDisclosure();
      recordHistory(before);
      toast("Fondo generado por IA. Revísalo antes de descargar.", "success");
      announce("Fondo generado por IA aplicado. Revísalo antes de descargar.");
    }, 1300);
  }

  function showAiError(message) {
    dom.aiError.textContent = message;
    dom.aiError.hidden = false;
    announce(message);
  }

  function hideAiError() {
    dom.aiError.hidden = true;
  }

  function showBgError() {
    dom.bgError.hidden = false;
    announce("No podemos usar este archivo como fondo.");
  }

  function hideBgError() {
    dom.bgError.hidden = true;
  }

  /* ==========================================================================
     Exportación
     ========================================================================== */

  function openExport({ progress = false } = {}) {
    if (!canExport(state.workspace)) {
      toast("Primero quita el fondo para descargar la imagen.", "info");
      announce("Primero quita el fondo para descargar la imagen.");
      return;
    }
    if (!dom.exportDialog.open) {
      state.dialogTrigger = document.activeElement;
      resetExportDialog();
      dom.exportDialog.showModal();
    }
    state.exportBusy = progress;
    dom.exportForm.hidden = progress;
    dom.exportProgress.hidden = !progress;
    dom.exportActions.hidden = progress;

    if (progress) {
      announce("Preparando la descarga.");
      state.exportTimer = window.setTimeout(() => {
        state.exportTimer = null;
        completeExport();
      }, 1800);
    } else {
      updateExportSummary();
      window.requestAnimationFrame(() => {
        const first = $('input[name="export-format"]', dom.exportDialog);
        first?.focus();
      });
    }
  }

  function closeExport() {
    if (state.exportTimer) {
      window.clearTimeout(state.exportTimer);
      state.exportTimer = null;
    }
    state.exportBusy = false;
    if (dom.exportDialog.open) dom.exportDialog.close();
    resetExportDialog();
    if (state.workspace === "exporting") {
      setWorkspaceState("editor", { jump: "editor" });
    }
  }

  function resetExportDialog() {
    dom.exportForm.hidden = false;
    dom.exportProgress.hidden = true;
    dom.exportActions.hidden = false;
    state.exportBusy = false;
  }

  function startDownload() {
    if (state.exportBusy) return;
    state.exportBusy = true;
    dom.exportForm.hidden = true;
    dom.exportProgress.hidden = false;
    dom.exportActions.hidden = true;
    announce("Preparando la descarga. Componiendo la imagen en el navegador.");
    state.exportTimer = window.setTimeout(() => {
      state.exportTimer = null;
      completeExport();
    }, 1200);
  }

  function completeExport() {
    state.exportBusy = false;
    if (dom.exportDialog.open) dom.exportDialog.close();
    resetExportDialog();
    state.edited = false;
    state.exported = true;
    setWorkspaceState("exported", {
      jump: "exported",
      announceState: true,
      focus: true,
    });
    toast("Descargado. ¿Quieres crear otra imagen?", "success");
  }

  function updateExportSummary() {
    const formatInput = $('input[name="export-format"]:checked', dom.exportDialog);
    const sizeInput = $('input[name="export-size"]:checked', dom.exportDialog);
    state.exportFormat = formatInput?.value || "png";
    state.exportSize = sizeInput?.value || "original";
    state.quality = Number(dom.qualityRange.value);

    const high = state.exportSize === "high";
    const dimensions = high ? "3577 × 4472 px" : "2048 × 2560 px";
    const alpha =
      state.exportFormat === "png"
        ? "Sí (transparencia)"
        : state.exportFormat === "webp"
          ? "Sí (WebP)"
          : "No (fondo aplanado)";

    const baseWeights = {
      png: high ? 8.6 : 2.8,
      jpg: high ? 2.0 : 0.64,
      webp: high ? 1.3 : 0.42,
    };
    const factor = state.exportFormat === "png" ? 1 : state.quality / 90;
    const weight = baseWeights[state.exportFormat] * factor;

    dom.exportDimensions.textContent = dimensions;
    dom.exportWeight.textContent = `~${weight.toFixed(1).replace(".", ",")} MB`;
    dom.exportAlpha.textContent = alpha;
    dom.qualityField.hidden = state.exportFormat === "png";
    dom.qualityOutput.textContent = `${state.quality}%`;
  }

  /* ==========================================================================
     Tabs
     ========================================================================== */

  function visibleTabs() {
    return $$(".tab", dom.panel).filter((tab) => !tab.hidden);
  }

  function activateTab(id, { focus = false } = {}) {
    const target = document.getElementById(id);
    if (!target || target.hidden) return;
    const tabs = visibleTabs();
    tabs.forEach((tab) => {
      const selected = tab.id === id;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute("aria-controls"));
      if (panel) panel.hidden = !selected;
    });
    state.currentTab = id;
    if (focus) target.focus();
  }

  function setAiFlag(flag, { silent = false } = {}) {
    state.aiFlag = Boolean(flag);
    dom.aiFlag.checked = state.aiFlag;
    dom.tabAi.hidden = !state.aiFlag;
    if (!state.aiFlag && state.currentTab === "tab-ai") {
      activateTab("tab-color");
    }
    if (!state.aiFlag && state.workspace === "ai") {
      setWorkspaceState("editor", { jump: "editor" });
    }
    if (!silent) {
      announce(state.aiFlag ? "Fondo IA activado." : "Fondo IA desactivado.");
    }
  }

  /* ==========================================================================
     Bottom sheet móvil
     ========================================================================== */

  function openSheet(tabId) {
    if (!isMobile()) {
      if (tabId) activateTab(tabId);
      return;
    }
    if (tabId) activateTab(tabId);
    state.sheetTrigger = document.activeElement;
    state.sheetOpen = true;
    dom.panel.classList.add("is-open");
    dom.panel.removeAttribute("inert");
    dom.panel.removeAttribute("aria-hidden");
    dom.sheetBackdrop.hidden = false;
    document.body.classList.add("sheet-open");
    window.requestAnimationFrame(() => {
      const visibleBlock = $(".panel-block:not([hidden])", dom.panel);
      const preferred = tabId
        ? document.getElementById(tabId)
        : $(
            "button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [href]",
            visibleBlock || dom.panel,
          );
      if (preferred && isFocusable(preferred)) preferred.focus();
      else dom.panel.querySelector(".sheet-head .icon-btn")?.focus();
    });
    announce("Controles de edición abiertos.");
  }

  function closeSheet(returnFocus = true) {
    if (!state.sheetOpen) {
      if (isMobile()) {
        dom.panel.setAttribute("inert", "");
        dom.panel.setAttribute("aria-hidden", "true");
      }
      return;
    }
    state.sheetOpen = false;
    dom.panel.classList.remove("is-open");
    dom.sheetBackdrop.hidden = true;
    document.body.classList.remove("sheet-open");
    if (isMobile()) {
      dom.panel.setAttribute("inert", "");
      dom.panel.setAttribute("aria-hidden", "true");
    }
    if (returnFocus && state.sheetTrigger && document.contains(state.sheetTrigger)) {
      state.sheetTrigger.focus();
    }
  }

  function syncPanelMode() {
    if (isMobile()) {
      if (!state.sheetOpen) {
        dom.panel.setAttribute("inert", "");
        dom.panel.setAttribute("aria-hidden", "true");
      }
    } else {
      state.sheetOpen = false;
      dom.panel.classList.remove("is-open");
      dom.panel.removeAttribute("inert");
      dom.panel.removeAttribute("aria-hidden");
      dom.sheetBackdrop.hidden = true;
      document.body.classList.remove("sheet-open");
    }
  }

  function focusPanel() {
    if (isMobile()) {
      openSheet(state.workspace === "compare" ? null : state.currentTab);
      if (state.workspace === "compare") {
        window.requestAnimationFrame(() => dom.compareRange.focus());
      }
      return;
    }
    const visibleBlock = $(".panel-block:not([hidden])", dom.panel);
    const target = $(
      "button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [href]",
      visibleBlock || dom.panel,
    );
    if (target && isFocusable(target)) target.focus();
    else focusHeading(dom.workspaceHeading);
  }

  /* ==========================================================================
     Diálogos
     ========================================================================== */

  function openPrivacy() {
    state.dialogTrigger = document.activeElement;
    if (!dom.privacyDialog.open) dom.privacyDialog.showModal();
  }

  function closePrivacy() {
    if (dom.privacyDialog.open) dom.privacyDialog.close();
  }

  function openUnsaved() {
    state.dialogTrigger = document.activeElement;
    if (!dom.unsavedDialog.open) dom.unsavedDialog.showModal();
    window.requestAnimationFrame(() => {
      const safe = $('[data-action="close-unsaved"]', dom.unsavedDialog);
      safe?.focus();
    });
  }

  function closeUnsaved() {
    if (dom.unsavedDialog.open) dom.unsavedDialog.close();
  }

  function confirmDiscard() {
    closeUnsaved();
    resetToLanding();
  }

  function closeAllDialogs() {
    if (dom.exportDialog.open) dom.exportDialog.close();
    if (dom.unsavedDialog.open) dom.unsavedDialog.close();
    if (dom.privacyDialog.open) dom.privacyDialog.close();
    resetExportDialog();
  }

  /* ==========================================================================
     Reinicio
     ========================================================================== */

  function requestNewImage() {
    if (state.screen === "workspace" && state.edited && !state.exported) {
      openUnsaved();
      return;
    }
    resetToLanding();
  }

  function resetToLanding() {
    closeAllDialogs();
    closeSheet(false);
    clearTimers();
    stopRateCountdown();
    state.objectUrls.forEach((url) => URL.revokeObjectURL(url));
    state.objectUrls = [];
    state.edited = false;
    state.exported = false;
    state.aiGenerated = false;
    state.bgApplied = false;
    state.bg = { type: "none", value: "transparent", name: "Sin fondo" };
    state.transform = { scale: 100, x: 0, y: 0 };
    state.history = [];
    state.future = [];
    state.compareReturn = "editor";
    state.currentTab = "tab-color";
    state.file = { ...DEFAULT_FILE };
    state.processingStep = 2;
    state.rateRemaining = 0;
    state.exportBusy = false;

    dom.landingError.hidden = true;
    dom.dropzone.classList.remove("is-error");
    dom.offlineBanner.hidden = true;
    dom.fileInput.value = "";
    dom.bgInput.value = "";
    dom.aiPrompt.value = "Estudio minimalista con luz cálida y sombras suaves";
    updateAiCounter();
    hideAiError();
    hideBgError();
    syncBackgroundControls();
    applyTransform(true);
    updateUndoButtons();
    activateTab("tab-color");
    updateFileCard();
    setWorkspaceState("ready", { jump: "landing" });
    showScreen("landing");
    dom.stateJump.value = "landing";
    focusHeading(dom.heroTitle);
    announce("Nueva imagen. Sube un archivo para empezar.");
  }

  function updateAiCounter() {
    const length = dom.aiPrompt.value.length;
    dom.aiCounter.textContent = `${length} / 160`;
  }

  function startRateCountdown(seconds) {
    stopRateCountdown();
    state.rateRemaining = seconds;
    updateRateCountdown();
    state.rateInterval = window.setInterval(() => {
      state.rateRemaining = Math.max(0, state.rateRemaining - 1);
      updateRateCountdown();
      if (state.rateRemaining === 0) {
        stopRateCountdown();
        announce("Ya puedes reintentar el recorte.");
      }
    }, 1000);
  }

  function stopRateCountdown() {
    if (state.rateInterval) {
      window.clearInterval(state.rateInterval);
      state.rateInterval = null;
    }
  }

  function updateRateCountdown() {
    const text = formatTime(state.rateRemaining);
    dom.rateCountdown.textContent = text;
    dom.rateCountdownPanel.textContent = text;
    const ready = state.rateRemaining <= 0;
    dom.rateRetry.disabled = !ready;
    dom.rateRetry.textContent = ready ? "Reintentar" : `Reintentar en ${text}`;
  }

  /* ==========================================================================
     Acciones
     ========================================================================== */

  function handleAction(action) {
    switch (action) {
      case "toggle-theme":
        applyTheme(state.theme === "dark" ? "light" : "dark", { persist: true });
        break;
      case "choose-file":
        chooseFile();
        break;
      case "process":
        startProcessing();
        break;
      case "cancel-process":
        cancelProcessing();
        break;
      case "retry":
        retryProcessing();
        break;
      case "retry-rate":
        retryProcessing();
        break;
      case "change-image":
      case "new-image":
        requestNewImage();
        break;
      case "edit-bg":
        setWorkspaceState("editor", { jump: "editor", announceState: true });
        if (isMobile()) openSheet(state.currentTab);
        window.requestAnimationFrame(() => {
          const tab = document.getElementById(state.currentTab);
          tab?.focus();
        });
        break;
      case "compare":
        enterCompare();
        break;
      case "exit-compare":
        exitCompare();
        break;
      case "open-export":
        closeSheet(false);
        openExport();
        break;
      case "close-export":
        closeExport();
        break;
      case "download":
        startDownload();
        break;
      case "open-privacy":
        openPrivacy();
        break;
      case "close-privacy":
        closePrivacy();
        break;
      case "close-unsaved":
        closeUnsaved();
        break;
      case "confirm-discard":
        confirmDiscard();
        break;
      case "close-sheet":
        closeSheet();
        break;
      case "focus-controls":
        focusPanel();
        break;
      case "generate-ai":
        generateAiBackground();
        break;
      case "undo":
        undo();
        break;
      case "redo":
        redo();
        break;
      case "center":
        setTransform({ x: 0, y: 0 });
        break;
      case "fit":
        setTransform({ scale: 88, x: 0, y: 0 });
        break;
      case "cover":
        setTransform({ scale: 112, x: 0, y: 0 });
        break;
      case "reset-transform":
        setTransform({ scale: 100, x: 0, y: 0 });
        break;
      default:
        break;
    }
  }

  /* ==========================================================================
     Eventos
     ========================================================================== */

  document.addEventListener("click", (event) => {
    const actionElement = event.target.closest("[data-action]");
    if (actionElement) {
      if (actionElement.tagName === "A") event.preventDefault();
      handleAction(actionElement.dataset.action);
      return;
    }
    const placeholder = event.target.closest('a[href="#"]');
    if (placeholder) {
      event.preventDefault();
      toast("Contenido legal y de licencias pendiente de F15.", "info");
    }
  });

  $$("#brand-home, #app-home").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (state.screen === "workspace") requestNewImage();
      else window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  dom.stateJump.addEventListener("change", () => {
    showState(dom.stateJump.value, { focus: true });
  });

  dom.aiFlag.addEventListener("change", () => {
    setAiFlag(dom.aiFlag.checked);
  });

  dom.protoReset.addEventListener("click", () => {
    resetToLanding();
    dom.stateJump.value = "landing";
    dom.stateJump.focus();
    toast("Demo reiniciada.", "info");
  });

  dom.dropzone.addEventListener("click", chooseFile);
  dom.dropzone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      chooseFile();
    }
  });
  dom.fileInput.addEventListener("change", () => {
    const file = dom.fileInput.files?.[0];
    if (file) handleFile(file);
    dom.fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach((type) => {
    dom.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      dom.dropzone.classList.add("is-drag");
    });
  });
  ["dragleave", "dragend"].forEach((type) => {
    dom.dropzone.addEventListener(type, () => {
      dom.dropzone.classList.remove("is-drag");
    });
  });
  dom.dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dom.dropzone.classList.remove("is-drag");
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  document.addEventListener("paste", (event) => {
    const item = Array.from(event.clipboardData?.items || []).find((entry) =>
      entry.type.startsWith("image/"),
    );
    if (!item) return;
    const file = item.getAsFile();
    if (file) {
      event.preventDefault();
      handleFile(file);
    }
  });

  window.addEventListener("dragover", (event) => event.preventDefault());
  window.addEventListener("drop", (event) => {
    if (!dom.dropzone.contains(event.target)) event.preventDefault();
  });

  dom.panel.addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const before = snapshot();

    if (input.name === "bg-color") {
      if (input.value === "transparent") {
        state.bg = { type: "none", value: "transparent", name: "Sin fondo" };
        state.bgApplied = false;
        state.aiGenerated = false;
        updateStageBackground();
        updateAiDisclosure();
      } else {
        const name =
          input.closest(".swatch-option")?.querySelector(".swatch-name")?.textContent?.trim() ||
          "Color";
        state.bg = { type: "color", value: input.value, name };
        state.bgApplied = true;
        state.aiGenerated = false;
        dom.hexInput.value = input.value.toUpperCase();
        dom.hexPicker.value = input.value;
        updateStageBackground();
        updateAiDisclosure();
      }
      recordHistory(before);
      return;
    }

    if (input.name === "bg-gradient" || input.name === "bg-library") {
      const name =
        input
          .closest(".gradient-option, .library-option")
          ?.querySelector(".gradient-name, .library-meta strong")
          ?.textContent?.trim() || "Fondo";
      setBackgroundClass(input.dataset.bg, name);
      return;
    }
  });

  dom.hexInput.addEventListener("focus", () => {
    state.hexBefore = snapshot();
  });
  dom.hexInput.addEventListener("input", () => {
    const normalized = normalizeHex(dom.hexInput.value);
    if (!normalized) {
      dom.hexHint.textContent = "Usa un hex de 3 o 6 dígitos, por ejemplo #C6F24E.";
      dom.hexHint.classList.add("is-error");
      return;
    }
    dom.hexHint.textContent = "Hex de 6 dígitos. El cambio se aplica en vivo.";
    dom.hexHint.classList.remove("is-error");
    dom.hexPicker.value = normalized;
    state.bg = { type: "color", value: normalized, name: "Personalizado" };
    state.bgApplied = true;
    state.aiGenerated = false;
    $$('input[name="bg-color"]', dom.panel).forEach((input) => {
      input.checked = false;
    });
    updateStageBackground();
    updateAiDisclosure();
    state.edited = true;
  });
  dom.hexInput.addEventListener("change", () => {
    const normalized = normalizeHex(dom.hexInput.value);
    if (!normalized) return;
    dom.hexInput.value = normalized.toUpperCase();
    if (state.hexBefore) {
      recordHistory(state.hexBefore);
      state.hexBefore = null;
    }
  });
  dom.hexInput.addEventListener("blur", () => {
    state.hexBefore = null;
  });

  dom.hexPicker.addEventListener("focus", () => {
    state.hexBefore = snapshot();
  });
  dom.hexPicker.addEventListener("input", () => {
    const value = dom.hexPicker.value;
    dom.hexInput.value = value.toUpperCase();
    dom.hexHint.textContent = "Hex de 6 dígitos. El cambio se aplica en vivo.";
    dom.hexHint.classList.remove("is-error");
    state.bg = { type: "color", value, name: "Personalizado" };
    state.bgApplied = true;
    state.aiGenerated = false;
    $$('input[name="bg-color"]', dom.panel).forEach((input) => {
      input.checked = false;
    });
    updateStageBackground();
    updateAiDisclosure();
    state.edited = true;
  });
  dom.hexPicker.addEventListener("change", () => {
    if (state.hexBefore) {
      recordHistory(state.hexBefore);
      state.hexBefore = null;
    }
  });

  dom.bgInput.addEventListener("change", () => {
    const file = dom.bgInput.files?.[0];
    dom.bgInput.value = "";
    if (!file) return;
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type) || file.size > 15 * 1024 * 1024) {
      showBgError();
      return;
    }
    hideBgError();
    const before = snapshot();
    const url = URL.createObjectURL(file);
    state.objectUrls.push(url);
    state.bg = { type: "image", value: url, name: "Imagen propia" };
    state.bgApplied = true;
    state.aiGenerated = false;
    applyBackgroundStyles();
    updateAiDisclosure();
    recordHistory(before);
    toast("Fondo aplicado. Se queda en tu navegador.", "success");
  });

  [dom.scaleRange, dom.xRange, dom.yRange].forEach((range) => {
    range.addEventListener("focus", captureTransformBefore);
    range.addEventListener("pointerdown", captureTransformBefore);
    range.addEventListener("input", () => {
      const next = { ...state.transform };
      if (range === dom.scaleRange) next.scale = Number(range.value);
      if (range === dom.xRange) next.x = Number(range.value);
      if (range === dom.yRange) next.y = Number(range.value);
      setTransform(next, { record: false });
      state.edited = true;
    });
    range.addEventListener("change", commitTransform);
  });

  dom.compareRange.addEventListener("input", () => {
    updateCompare(dom.compareRange.value);
  });

  $$(".tab", dom.panel).forEach((tab) => {
    tab.addEventListener("click", () => activateTab(tab.id));
    tab.addEventListener("keydown", (event) => {
      const tabs = visibleTabs();
      const index = tabs.indexOf(tab);
      if (index < 0) return;
      let next = null;
      if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
      if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
      if (event.key === "Home") next = tabs[0];
      if (event.key === "End") next = tabs[tabs.length - 1];
      if (next) {
        event.preventDefault();
        activateTab(next.id, { focus: true });
      }
    });
  });

  dom.aiPrompt.addEventListener("input", () => {
    updateAiCounter();
    hideAiError();
  });

  $$("[data-prompt]", dom.panel).forEach((button) => {
    button.addEventListener("click", () => {
      dom.aiPrompt.value = button.dataset.prompt || "";
      updateAiCounter();
      hideAiError();
      dom.aiPrompt.focus();
    });
  });

  $$('input[name="export-format"]', dom.exportDialog).forEach((input) => {
    input.addEventListener("change", updateExportSummary);
  });
  $$('input[name="export-size"]', dom.exportDialog).forEach((input) => {
    input.addEventListener("change", updateExportSummary);
  });
  dom.qualityRange.addEventListener("input", updateExportSummary);

  dom.sheetBackdrop.addEventListener("click", () => closeSheet());

  dom.exportDialog.addEventListener("close", resetExportDialog);
  dom.unsavedDialog.addEventListener("close", () => {
    if (dom.unsavedDialog.returnValue === "discard") resetToLanding();
  });

  document.addEventListener("keydown", (event) => {
    const isEditable =
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.target?.isContentEditable;

    if (event.key === "Escape" && state.sheetOpen) {
      event.preventDefault();
      closeSheet();
      return;
    }

    if (event.key === "Tab" && state.sheetOpen) {
      const focusables = $$(
        'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
        dom.panel,
      ).filter(isFocusable);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !isEditable && state.screen === "workspace") {
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        redo();
      }
    }
  });

  window.addEventListener("resize", syncPanelMode);
  window.addEventListener("beforeunload", (event) => {
    if (state.edited && !state.exported) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  if (typeof systemTheme.addEventListener === "function") {
    systemTheme.addEventListener("change", (event) => {
      if (!storedTheme()) applyTheme(event.matches ? "dark" : "light");
    });
  }

  /* ==========================================================================
     Inicialización
     ========================================================================== */

  function init() {
    applyTheme(initialTheme());
    setAiFlag(true, { silent: true });
    syncBackgroundControls();
    applyTransform(true);
    updateUndoButtons();
    updateAiCounter();
    syncPanelMode();
    showState("landing", { focus: false });
    updateExportSummary();
    dom.stateJump.value = "landing";
    announce(
      "Prototipo de Cutly. Sube una imagen o usa los controles de estado para revisar cada pantalla.",
    );
  }

  window.cutlyPrototype = {
    showState,
    getState: () => ({ ...state, history: state.history.length, future: state.future.length }),
  };

  init();
})();
