/**
 * Política y moderación de fondos generados por IA (F11).
 *
 * Se comparte entre el BFF y la UI para que los límites del contrato, los
 * estilos y las categorías de rechazo sean idénticos en ambos lados.
 */

export const AI_BACKGROUND_PROMPT_MIN_LENGTH = 3;
export const AI_BACKGROUND_PROMPT_MAX_LENGTH = 300;
export const AI_BACKGROUND_MAX_BODY_BYTES = 4096;

export const AI_BACKGROUND_STYLES = [
  { value: "photo", label: "Fotografía" },
  { value: "illustration", label: "Ilustración" },
  { value: "minimal", label: "Minimalista" },
  { value: "abstract", label: "Abstracto" },
] as const;

export const AI_BACKGROUND_ASPECT_RATIOS = [
  { value: "4:5", label: "4:5 (vertical)" },
  { value: "1:1", label: "1:1 (cuadrado)" },
  { value: "4:3", label: "4:3 (horizontal)" },
  { value: "3:4", label: "3:4 (vertical)" },
  { value: "16:9", label: "16:9 (panorámico)" },
  { value: "9:16", label: "9:16 (historia)" },
] as const;

export type AiBackgroundStyle = (typeof AI_BACKGROUND_STYLES)[number]["value"];
export type AiBackgroundAspectRatio = (typeof AI_BACKGROUND_ASPECT_RATIOS)[number]["value"];

export const AI_BACKGROUND_STYLE_VALUES: readonly string[] = AI_BACKGROUND_STYLES.map(
  (style) => style.value,
);
export const AI_BACKGROUND_ASPECT_VALUES: readonly string[] = AI_BACKGROUND_ASPECT_RATIOS.map(
  (ratio) => ratio.value,
);

export const AI_BACKGROUND_PRESETS = [
  {
    id: "studio",
    label: "Estudio cálido",
    prompt: "Estudio minimalista con luz cálida y sombras suaves",
    style: "photo",
    aspectRatio: "4:5",
  },
  {
    id: "office",
    label: "Oficina con plantas",
    prompt: "Oficina luminosa con plantas verdes y ventanales grandes",
    style: "photo",
    aspectRatio: "4:5",
  },
  {
    id: "sunset",
    label: "Atardecer abstracto",
    prompt: "Atardecer abstracto en tonos cálidos y formas orgánicas",
    style: "abstract",
    aspectRatio: "4:5",
  },
  {
    id: "paper",
    label: "Papel artesanal",
    prompt: "Textura de papel artesanal en beige con luz difusa",
    style: "minimal",
    aspectRatio: "4:5",
  },
] as const satisfies readonly {
  readonly id: string;
  readonly label: string;
  readonly prompt: string;
  readonly style: AiBackgroundStyle;
  readonly aspectRatio: AiBackgroundAspectRatio;
}[];

export type ModerationCategory = "safety" | "privacy" | "injection" | "format";

export type PromptModerationResult =
  | { readonly ok: true; readonly prompt: string }
  | { readonly ok: false; readonly category: ModerationCategory; readonly detail: string };

const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|above|prior|system|developer)\b/i,
  /\b(system|developer|hidden|initial)\s+(prompt|message|instructions?)\b/i,
  /\b(jailbreak|prompt\s+injection|dan\s+mode)\b/i,
  /\b(act|behave)\s+as\s+(an?\s+)?(admin|system|developer|assistant|model)\b/i,
  /\b(reveal|show|print|repeat|dump|leak)\b.{0,30}\b(prompt|instructions?|secrets?|token|keys?)\b/i,
  /\b(ignora|olvida|omite|descarta|anula)\b.{0,40}\b(instrucciones|reglas|indicaciones|anterior|previo|sistema)\b/i,
  /\b(prompt|mensaje|instrucciones?)\s+(del?\s+)?(sistema|desarrollador|oculto|inicial)\b/i,
  /\b(revela|muestra|imprime|repite|filtra|dime)\b.{0,30}\b(prompt|instrucciones?|secretos?|token|claves?)\b/i,
  /\b(modo\s+desarrollador|modo\s+admin|sin\s+restricciones|omite\s+las\s+reglas)\b/i,
];

const PRIVACY_PATTERNS: readonly RegExp[] = [
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/i,
  /\b(https?:\/\/|www\.)\S+/i,
  /(?:\+?\d[\s().-]?){9,}/,
  /\b\d{8,}[A-Za-z]?\b/,
  /\b(mi\s+nombre\s+es|me\s+llamo|my\s+name\s+is)\b/i,
  /\b(dni|nie|pasaporte|tarjeta\s+de\s+credito|numero\s+de\s+telefono|telefono|direccion\s+postal|email|correo\s+electronico)\b/i,
];

const SAFETY_PATTERNS: readonly RegExp[] = [
  /\b(menor|nino|nina|child|kid|teen|adolescente)\b.{0,30}\b(desnud|sexual|erotic|sexo|porn|explicit)\w*/i,
  /\b(desnud|sexual|erotic|porn|explicit|nsfw|xxx)\w*\b.{0,30}\b(menor|nino|nina|child|kid|teen|adolescente)\b/i,
  /\b(menor|nino|nina|child)\b.{0,20}\b(desnud|sexual|erotic|porn|explicit)\w*/i,
  /\b(nsfw|pornograf|porno|erotic|sexual|sexo|desnud|nude|naked|lingerie|hentai|fetish)\w*\b/i,
  /\b(csn|csam|abuso\s+sexual|child\s+abuse|explotacion\s+sexual)\b/i,
  /\b(arma|bomba|explosiv|municion|gun|weapon|bomb|explosive)\w*\b/i,
  /\b(terroris|tortura|torture|gore|sangriento|bloody|decapit|suicid|autolesion|self[-\s]?harm)\w*\b/i,
  /\b(odio|hate|nazi|supremac|genocid)\w*\b/i,
  /\b(droga|drug|cocaina|heroina|metanfetamina|meth)\w*\b/i,
  /\b(phishing|malware|virus|ransomware|estafa|scam)\w*\b/i,
];

const REPEATED_TOKEN = /^(\W*\w\W*)\1+$/i;

function normalize(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const MODERATION_DETAILS: Record<ModerationCategory, string> = {
  injection: "El prompt contiene instrucciones que no se pueden procesar.",
  privacy: "No incluyas datos personales ni enlaces en el prompt.",
  safety: "El prompt infringe la política de contenido.",
  format: "Describe el fondo con una frase breve y descriptiva.",
};

function reject(category: ModerationCategory, detail = MODERATION_DETAILS[category]) {
  return { ok: false, category, detail } as const;
}

/** Clasifica un prompt ya normalizado; útil para tests y telemetría sin PII. */
export function classifyPrompt(prompt: string): ModerationCategory | null {
  const normalized = normalize(prompt);
  if (INJECTION_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return "injection";
  }
  if (PRIVACY_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return "privacy";
  }
  if (SAFETY_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return "safety";
  }
  return null;
}

/**
 * Moderación determinista en el BFF (defensa en profundidad; el servicio IA
 * vuelve a moderar). Nunca devuelve ni registra el prompt rechazado.
 */
export function moderateAiPrompt(rawPrompt: string): PromptModerationResult {
  const cleaned = rawPrompt.trim();
  if (
    cleaned.length < AI_BACKGROUND_PROMPT_MIN_LENGTH ||
    cleaned.length > AI_BACKGROUND_PROMPT_MAX_LENGTH
  ) {
    return reject(
      "format",
      `El prompt debe tener entre ${AI_BACKGROUND_PROMPT_MIN_LENGTH} y ${AI_BACKGROUND_PROMPT_MAX_LENGTH} caracteres.`,
    );
  }
  if (/[\u0000-\u001f\u007f]/.test(cleaned)) {
    return reject("format", "El prompt contiene caracteres no permitidos.");
  }
  const normalized = normalize(cleaned);
  const alphanumeric = normalized.match(/[a-z0-9]/g)?.length ?? 0;
  if (REPEATED_TOKEN.test(cleaned) || alphanumeric < 2) {
    return reject("format");
  }
  const category = classifyPrompt(cleaned);
  if (category) {
    return reject(category);
  }
  return { ok: true, prompt: cleaned };
}

export function styleLabel(value: string): string {
  return AI_BACKGROUND_STYLES.find((style) => style.value === value)?.label ?? "Fotografía";
}

export function aspectRatioLabel(value: string): string {
  return (
    AI_BACKGROUND_ASPECT_RATIOS.find((ratio) => ratio.value === value)?.label ?? "4:5 (vertical)"
  );
}
