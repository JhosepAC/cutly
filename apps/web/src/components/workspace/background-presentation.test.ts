import { describe, expect, it } from "vitest";
import {
  backgroundCss,
  backgroundLabel,
  checkerboardStyle,
  colorBackgrounds,
  gradientPreviewStyle,
} from "@/components/workspace/background-presentation";
import type { Background } from "@/lib/composition/model";

describe("background presentation", () => {
  it("exposes curated solid colors and checkerboard tokens", () => {
    expect(colorBackgrounds.map((color) => color.label)).toContain("Lima");
    expect(colorBackgrounds.every((color) => /^#[0-9a-f]{6}$/i.test(color.value))).toBe(true);
    expect(checkerboardStyle.backgroundImage).toContain("linear-gradient");
    expect(checkerboardStyle.backgroundSize).toBe("16px 16px");
  });

  it("maps every background kind to CSS", () => {
    const transparent = backgroundCss({ kind: "transparent" });
    expect(transparent.className).toBe("checkerboard");
    expect(transparent.style.backgroundColor).toBe("var(--color-checker-b)");

    expect(backgroundCss({ kind: "color", value: "#c6f24e" }).style.backgroundColor).toBe(
      "#c6f24e",
    );

    const gradient = backgroundCss({
      kind: "gradient",
      stops: [
        { color: "#000000", position: 0 },
        { color: "#ffffff", position: 100 },
      ],
      angle: 45,
    });
    expect(gradient.style.backgroundImage).toBe("linear-gradient(45deg, #000000 0%, #ffffff 100%)");
    expect(
      gradientPreviewStyle(
        [
          { color: "#000000", position: 0 },
          { color: "#ffffff", position: 100 },
        ],
        45,
      ).backgroundImage,
    ).toBe("linear-gradient(45deg, #000000 0%, #ffffff 100%)");

    expect(backgroundCss({ kind: "library", id: "paper", fit: "cover" }).style).toEqual({
      backgroundImage: "url(/backgrounds/thumbs/paper.png)",
      backgroundSize: "cover",
    });
    expect(
      backgroundCss({ kind: "library", id: "missing", fit: "cover" }).style.backgroundColor,
    ).toBe("#cfd8d3");

    expect(
      backgroundCss({ kind: "upload", id: "u1", name: "a.png", fit: "cover" }, "blob:a").style,
    ).toMatchObject({ backgroundImage: "url(blob:a)", backgroundSize: "cover" });
    expect(
      backgroundCss({ kind: "upload", id: "u1", name: "a.png", fit: "cover" }, null).style
        .backgroundColor,
    ).toBe("#cfd8d3");

    expect(backgroundCss({ kind: "ai", prompt: "estudio" }).style.backgroundImage).toContain(
      "linear-gradient",
    );
    expect(backgroundCss({ kind: "ai", prompt: "estudio" }, null, "blob:ai-1").style).toEqual({
      backgroundImage: "url(blob:ai-1)",
      backgroundSize: "cover",
    });
  });

  it("labels every background kind in Spanish", () => {
    const cases: readonly [Background, string][] = [
      [{ kind: "transparent" }, "Sin fondo (transparencia)"],
      [{ kind: "color", value: "#c6f24e" }, "Color #C6F24E"],
      [
        {
          kind: "gradient",
          stops: [
            { color: "#000000", position: 0 },
            { color: "#ffffff", position: 100 },
          ],
          angle: 0,
        },
        "Degradado",
      ],
      [{ kind: "library", id: "paper", fit: "cover" }, "Papel"],
      [{ kind: "library", id: "missing", fit: "contain" }, "Biblioteca"],
      [{ kind: "upload", id: "u1", name: "mio.png", fit: "cover" }, "Imagen propia: mio.png"],
      [{ kind: "ai", prompt: "x" }, "Fondo generado por IA"],
    ];
    for (const [background, label] of cases) {
      expect(backgroundLabel(background)).toBe(label);
    }
  });
});
