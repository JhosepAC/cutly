#!/usr/bin/env python3
"""Build contact sheets and a blind review page for the qualitative F01 set."""

from __future__ import annotations

import argparse
import html
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

TILE = 320
LABEL_H = 30
BG = (255, 255, 255)


def font(size: int = 16) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ):
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def checker(size: tuple[int, int], square: int = 16) -> Image.Image:
    image = Image.new("RGB", size, (246, 246, 246))
    draw = ImageDraw.Draw(image)
    for y in range(0, size[1], square):
        for x in range(0, size[0], square):
            if ((x // square) + (y // square)) % 2:
                draw.rectangle([x, y, x + square - 1, y + square - 1], fill=(222, 222, 222))
    return image


def load_rgb(path: Path) -> Image.Image:
    return Image.open(path).convert("RGB")


def cutout(image_path: Path, mask_path: Path | None) -> Image.Image:
    original = load_rgb(image_path)
    tile = checker((TILE, TILE))
    if mask_path and mask_path.exists():
        mask = Image.open(mask_path).convert("L")
        if mask.size != original.size:
            mask = mask.resize(original.size, Image.Resampling.LANCZOS)
        rgba = original.convert("RGBA")
        rgba.putalpha(mask)
        contained = ImageOps.contain(rgba, (TILE, TILE), Image.Resampling.LANCZOS)
        tile.paste(contained, ((TILE - contained.width) // 2, (TILE - contained.height) // 2), contained)
    else:
        contained = ImageOps.contain(original, (TILE, TILE), Image.Resampling.LANCZOS)
        tile.paste(contained, ((TILE - contained.width) // 2, (TILE - contained.height) // 2))
    return tile


def original_tile(image_path: Path) -> Image.Image:
    tile = checker((TILE, TILE))
    contained = ImageOps.contain(load_rgb(image_path), (TILE, TILE), Image.Resampling.LANCZOS)
    tile.paste(contained, ((TILE - contained.width) // 2, (TILE - contained.height) // 2))
    return tile


def label_tile(tile: Image.Image, text: str) -> Image.Image:
    canvas = Image.new("RGB", (TILE, TILE + LABEL_H), BG)
    canvas.paste(tile, (0, LABEL_H))
    draw = ImageDraw.Draw(canvas)
    draw.text((8, 6), text, fill=(20, 20, 20), font=font(16))
    return canvas


def sheet(columns: list[tuple[str, list[Image.Image]]], out: Path) -> None:
    rows = max(len(images) for _, images in columns)
    width = TILE * len(columns)
    height = 30 + (TILE + LABEL_H) * rows
    canvas = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(canvas)
    for col, (title, images) in enumerate(columns):
        draw.text((col * TILE + 8, 6), title, fill=(0, 0, 0), font=font(18))
        for row, image in enumerate(images):
            canvas.paste(image, (col * TILE, 30 + row * (TILE + LABEL_H)))
    canvas.save(out, "JPEG", quality=90)
    print(f"wrote {out}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--results", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    base = args.manifest.parent
    entries = manifest["entries"]
    models = sorted(p.name for p in args.results.iterdir() if p.is_dir() and p.name != "review")
    args.out.mkdir(parents=True, exist_ok=True)

    originals = [label_tile(original_tile(base / e["image"]), f'{e["id"]} · {e.get("concept") or e.get("category")}') for e in entries]
    (args.out / "originals").mkdir(parents=True, exist_ok=True)
    for entry, tile in zip(entries, originals):
        tile.save(args.out / "originals" / f'{entry["id"]}.jpg', "JPEG", quality=90)

    columns: list[tuple[str, list[Image.Image]]] = [("Original", originals)]
    model_columns: dict[str, list[Image.Image]] = {}
    for model in models:
        tiles = []
        model_dir = args.results / model
        (args.out / model).mkdir(parents=True, exist_ok=True)
        for entry in entries:
            mask_path = model_dir / "masks" / f'{entry["id"]}.png'
            tile = cutout(base / entry["image"], mask_path)
            tile.save(args.out / model / f'{entry["id"]}.png', "PNG")
            tiles.append(tile)
        model_columns[model] = tiles
        columns.append((model, tiles))
        sheet([("Original", originals), (model, tiles)], args.out / f"sheet-{model}.jpg")

    sheet(columns, args.out / "sheet-all.jpg")

    # Blind HTML review: model names are hidden until the reviewer reveals them.
    # The page collects 1-5 scores and exports them as JSON so the human gate can
    # be computed without transcribing anything by hand.
    rows_html = []
    for entry in entries:
        concept = entry.get("concept") or entry.get("category") or ""
        cells = [
            f'<figure class="original"><img src="originals/{entry["id"]}.jpg" alt="Original {entry["id"]}" loading="lazy">'
            f'<figcaption>Original · {html.escape(concept)}</figcaption></figure>'
        ]
        for model in models:
            safe_model = html.escape(model)
            radios = "".join(
                f'<label><input type="radio" name="r-{entry["id"]}-{safe_model}" '
                f'value="{score}" data-image="{entry["id"]}" data-model="{safe_model}">'
                f'<span>{score}</span></label>'
                for score in range(1, 6)
            )
            cells.append(
                f'<figure class="model" data-model="{safe_model}" data-image="{entry["id"]}">'
                f'<img src="{safe_model}/{entry["id"]}.png" alt="Recorte {entry["id"]}" loading="lazy">'
                f'<figcaption><span class="slot">Recorte</span>'
                f'<span class="model-name">{safe_model}</span></figcaption>'
                f'<fieldset class="rating"><legend>Puntuación</legend>{radios}</fieldset>'
                f'</figure>'
            )
        rows_html.append(
            f'<section class="row" data-image="{entry["id"]}" '
            f'data-concept="{html.escape(concept)}" '
            f'data-category="{html.escape(entry.get("category") or "")}">'
            f'<h2>{entry["id"]} · {html.escape(concept)}</h2>'
            f'<div class="cells">{"".join(cells)}</div></section>'
        )

    page = """<!doctype html>
<html lang="es">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cutly F01 — revisión cualitativa</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0 32px 48px; font: 15px/1.5 system-ui, sans-serif; color: #111; background: #fff; }
  h1 { font-size: 28px; margin: 0 0 8px; }
  p.lead { max-width: 70ch; margin: 0 0 24px; }
  .toolbar { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: end; padding: 16px 0; margin-bottom: 8px; background: #fff; border-bottom: 1px solid #ddd; }
  .toolbar label { display: block; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
  .toolbar input { font: inherit; padding: 6px 8px; border: 1px solid #999; min-width: 220px; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  button { font: inherit; padding: 8px 14px; border: 1px solid #111; background: #fff; cursor: pointer; }
  button:hover { background: #111; color: #fff; }
  button.secondary { border-color: #999; color: #555; }
  button.secondary:hover { background: #555; border-color: #555; color: #fff; }
  #progress { margin: 0; font-size: 13px; color: #555; }
  section.row { margin: 0 0 32px; }
  h2 { font-size: 16px; margin: 0 0 8px; font-weight: 600; }
  .cells { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; align-items: start; }
  figure { margin: 0; background: #f4f4f4; }
  img { display: block; width: 100%; height: auto; }
  figcaption { padding: 6px 8px; font-size: 12px; }
  .model-name { display: none; margin-left: 6px; font-weight: 600; }
  body.revealed .model-name { display: inline; }
  .rating { margin: 0; padding: 4px 8px 8px; border: 0; }
  .rating legend { padding: 0; font-size: 11px; color: #555; }
  .rating label { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; margin-right: 4px; border: 1px solid #bbb; background: #fff; cursor: pointer; font-variant-numeric: tabular-nums; }
  .rating input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .rating input:checked + span { font-weight: 700; }
  .rating label:has(input:checked) { background: #111; color: #fff; border-color: #111; }
  .rating label:focus-within { outline: 2px solid #2563eb; outline-offset: 2px; }
  #summary { display: none; margin: 0 0 32px; padding: 16px; border: 1px solid #ddd; background: #fafafa; }
  body.revealed #summary { display: block; }
  #summary table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
  #summary th, #summary td { padding: 4px 12px 4px 0; text-align: left; }
  @media (max-width: 900px) { body { padding: 0 16px 32px; } .cells { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
<body>
<h1>Cutly F01 — revisión cualitativa</h1>
<p class="lead">Cada fila muestra el original y tres recortes en orden aleatorio. Los nombres están ocultos para que la comparación sea a ciegas. Puntúa cada recorte de 1 a 5 (bordes, pelo, transparencias, logos, bajo contraste). Las puntuaciones se guardan en este navegador; al terminar, exporta el JSON y entrégalo junto con tu nombre.</p>
<div class="toolbar">
  <div>
    <label for="evaluator">Evaluador</label>
    <input id="evaluator" type="text" autocomplete="name" placeholder="Nombre o alias">
  </div>
  <div class="actions">
    <button id="reveal" type="button">Mostrar u ocultar modelos</button>
    <button id="export" type="button">Exportar JSON</button>
    <button id="clear" type="button" class="secondary">Borrar</button>
  </div>
  <p id="progress">0 / __TOTAL__ imágenes puntuadas</p>
</div>
<section id="summary">
  <h2>Resumen (visible al revelar)</h2>
  <table>
    <thead><tr><th>Modelo</th><th>Puntuaciones</th><th>Media</th></tr></thead>
    <tbody id="summary-body"></tbody>
  </table>
</section>
__ROWS__
<script>
const MODELS = __MODELS_JSON__;
const STORAGE_KEY = 'cutly-f01-ratings-v1';
const rows = Array.from(document.querySelectorAll('section.row'));
const state = { evaluator: '', ratings: {} };

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state.evaluator = parsed.evaluator || '';
      state.ratings = parsed.ratings || {};
    }
  } catch (error) {
    console.warn('No se pudo leer localStorage', error);
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('No se pudo guardar en localStorage', error);
  }
}

function slug(value) {
  const text = (value || 'anonimo').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
  return text.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'anonimo';
}

function renderSummary() {
  const body = document.getElementById('summary-body');
  body.innerHTML = '';
  for (const model of MODELS) {
    const values = [];
    for (const row of rows) {
      const value = state.ratings[row.dataset.image] && state.ratings[row.dataset.image][model];
      if (value) values.push(Number(value));
    }
    const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = model;
    const count = document.createElement('td');
    count.textContent = String(values.length);
    const avg = document.createElement('td');
    avg.textContent = mean === null ? '—' : mean.toFixed(2);
    tr.append(th, count, avg);
    body.appendChild(tr);
  }
}

function refresh() {
  document.getElementById('evaluator').value = state.evaluator;
  let complete = 0;
  for (const row of rows) {
    const image = row.dataset.image;
    const figures = Array.from(row.querySelectorAll('figure.model'));
    if (figures.every((figure) => state.ratings[image] && state.ratings[image][figure.dataset.model])) {
      complete += 1;
    }
    for (const figure of figures) {
      const value = state.ratings[image] && state.ratings[image][figure.dataset.model];
      for (const input of figure.querySelectorAll('input[type=radio]')) {
        input.checked = String(value) === input.value;
      }
    }
  }
  document.getElementById('progress').textContent = `${complete} / ${rows.length} imágenes puntuadas`;
  renderSummary();
}

function shuffleModels() {
  for (const row of rows) {
    const cells = row.querySelector('.cells');
    const figures = Array.from(cells.querySelectorAll('figure.model'));
    for (let i = figures.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [figures[i], figures[j]] = [figures[j], figures[i]];
    }
    figures.forEach((figure, index) => {
      cells.appendChild(figure);
      const slot = figure.querySelector('.slot');
      if (slot) slot.textContent = `Recorte ${String.fromCharCode(65 + index)}`;
    });
  }
}

document.addEventListener('change', (event) => {
  const input = event.target.closest('input[type=radio]');
  if (!input) return;
  const image = input.dataset.image;
  state.ratings[image] = state.ratings[image] || {};
  state.ratings[image][input.dataset.model] = Number(input.value);
  save();
  refresh();
});

document.getElementById('evaluator').addEventListener('input', (event) => {
  state.evaluator = event.target.value;
  save();
});

document.getElementById('reveal').addEventListener('click', () => {
  document.body.classList.toggle('revealed');
});

document.getElementById('clear').addEventListener('click', () => {
  if (!confirm('¿Borrar todas las puntuaciones guardadas en este navegador?')) return;
  state.evaluator = '';
  state.ratings = {};
  localStorage.removeItem(STORAGE_KEY);
  refresh();
});

document.getElementById('export').addEventListener('click', () => {
  const images = rows.map((row) => {
    const image = row.dataset.image;
    const ratings = {};
    for (const figure of row.querySelectorAll('figure.model')) {
      const value = state.ratings[image] && state.ratings[image][figure.dataset.model];
      if (value) ratings[figure.dataset.model] = Number(value);
    }
    return {
      id: image,
      concept: row.dataset.concept,
      category: row.dataset.category,
      ratings,
    };
  });
  const payload = {
    benchmark: 'F01',
    evaluator: state.evaluator || 'anonimo',
    created_at: new Date().toISOString(),
    scale: '1-5',
    models: MODELS,
    images,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `f01-ratings-${slug(state.evaluator)}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

load();
shuffleModels();
refresh();
</script>
</body>
</html>
"""
    page = (
        page.replace("__TOTAL__", str(len(entries)))
        .replace("__ROWS__", "".join(rows_html))
        .replace("__MODELS_JSON__", json.dumps(models, ensure_ascii=False))
    )
    (args.out / "review.html").write_text(page, encoding="utf-8")
    print(f"wrote {args.out / 'review.html'}")


if __name__ == "__main__":
    main()
