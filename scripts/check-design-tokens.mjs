#!/usr/bin/env node
/**
 * Verifica el contraste de los pares declarados en design/tokens/tokens.json.
 *
 * Uso: pnpm design:check:tokens
 * Requisitos: Node 24+ (sin dependencias externas).
 *
 * Criterio: WCAG 2.2 AA — 4,5:1 para texto normal y 3:1 para texto grande,
 * componentes de UI y anillos de foco.
 */

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tokensPath = path.join(root, "design", "tokens", "tokens.json");

function parseColor(value) {
  if (typeof value !== "string") return null;
  const input = value.trim();

  const hexMatch = input.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const hex = hexMatch[1];
    const full =
      hex.length === 3
        ? hex
            .split("")
            .map((char) => char + char)
            .join("")
        : hex;
    return [0, 2, 4].map((index) => Number.parseInt(full.slice(index, index + 2), 16));
  }

  const rgbMatch = input.match(
    /^rgba?\(\s*(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i,
  );
  if (rgbMatch) {
    const channels = rgbMatch.slice(1, 4).map((channel) => Number.parseInt(channel, 10));
    if (channels.every((channel) => channel >= 0 && channel <= 255)) return channels;
  }

  return null;
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foreground, background) {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

function formatRatio(value) {
  return value.toFixed(2).replace(".", ",");
}

const raw = await readFile(tokensPath, "utf8");
const tokens = JSON.parse(raw);

const errors = [];
const themes = Object.keys(tokens.themes ?? {});

if (themes.length < 2) {
  errors.push("Se esperaban al menos dos temas (light y dark).");
}

const tokenNames = new Set();
for (const theme of themes) {
  const colors = tokens.themes[theme]?.colors;
  if (!colors || typeof colors !== "object") {
    errors.push(`El tema "${theme}" no tiene colores.`);
    continue;
  }
  for (const name of Object.keys(colors)) {
    tokenNames.add(name);
    if (!parseColor(colors[name])) {
      errors.push(`El token "${theme}.${name}" no es un hex válido: ${colors[name]}`);
    }
  }
}

for (const theme of themes) {
  const colors = tokens.themes[theme]?.colors ?? {};
  const reference = tokens.themes[themes[0]]?.colors ?? {};
  const missing = Object.keys(reference).filter((name) => !(name in colors));
  const extra = Object.keys(colors).filter((name) => !(name in reference));
  if (missing.length) errors.push(`El tema "${theme}" no define: ${missing.join(", ")}`);
  if (extra.length) errors.push(`El tema "${theme}" define tokens extra: ${extra.join(", ")}`);
}

const checks = Array.isArray(tokens.checks) ? tokens.checks : [];
if (checks.length === 0) {
  errors.push("No hay comprobaciones de contraste declaradas en tokens.checks.");
}

let failures = 0;
const rows = [];

for (const check of checks) {
  const { theme, fg, bg, min, label } = check;
  const colors = tokens.themes?.[theme]?.colors;
  if (!colors) {
    errors.push(`Comprobación con tema desconocido: ${theme}`);
    continue;
  }

  const foreground = parseColor(colors[fg]);
  const background = parseColor(colors[bg]);
  if (!foreground || !background) {
    errors.push(`Comprobación "${label}": token inexistente (${theme}.${fg} / ${theme}.${bg}).`);
    continue;
  }

  const ratio = contrastRatio(foreground, background);
  const pass = ratio + 1e-9 >= min;
  if (!pass) failures += 1;
  rows.push({
    theme,
    label,
    pair: `${fg} / ${bg}`,
    ratio,
    min,
    pass,
  });
}

for (const row of rows) {
  const status = row.pass ? "OK  " : "FALLA";
  console.log(
    `${status}  ${row.theme.padEnd(5)}  ${formatRatio(row.ratio).padStart(5)}:1  ` +
      `(min ${formatRatio(row.min)})  ${row.label}  [${row.pair}]`,
  );
}

console.log("");

if (errors.length) {
  console.error("Errores de estructura:");
  for (const error of errors) console.error(`- ${error}`);
}

if (failures > 0) {
  console.error(`Contraste: ${failures} de ${rows.length} comprobaciones por debajo del mínimo.`);
  process.exit(1);
}

if (errors.length) {
  process.exit(1);
}

console.log(
  `Contraste OK: ${rows.length} comprobaciones en ${themes.length} temas ` +
    `(${tokenNames.size} tokens de color).`,
);
