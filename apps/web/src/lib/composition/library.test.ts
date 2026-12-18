import { describe, expect, it } from "vitest";
import {
  backgroundManifest,
  getLibraryItem,
  libraryBackground,
  libraryBackgrounds,
  parseBackgroundManifest,
} from "@/lib/composition/library";

const validItem = {
  id: "paper",
  name: "Papel",
  description: "Textura suave",
  thumb: "/backgrounds/thumbs/paper.png",
  src: "/backgrounds/paper.png",
  width: 1200,
  height: 1500,
  license: "CC0-1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  author: "Cutly",
  attribution: "Papel · Cutly",
  tags: ["cutly", "paper"],
};

const validManifest = { version: 1, license: "CC0-1.0", items: [validItem] };

describe("background library", () => {
  it("ships a curated manifest with license and attribution for every item", () => {
    expect(backgroundManifest.version).toBe(1);
    expect(libraryBackgrounds.length).toBeGreaterThanOrEqual(8);
    for (const item of libraryBackgrounds) {
      expect(item.license).toBe("CC0-1.0");
      expect(item.attribution.trim()).not.toBe("");
      expect(item.thumb).toMatch(/^\/backgrounds\/thumbs\//);
      expect(item.src).toMatch(/^\/backgrounds\//);
      expect(item.width).toBeGreaterThan(0);
      expect(item.height).toBeGreaterThan(0);
    }
  });

  it("parses a valid manifest and defaults the global license", () => {
    const parsed = parseBackgroundManifest(validManifest);
    expect(parsed.items).toEqual([validItem]);
    const withoutLicense = parseBackgroundManifest({
      ...validManifest,
      license: undefined,
    });
    expect(withoutLicense.license).toBe("CC0-1.0");
    const customLicense = parseBackgroundManifest({ ...validManifest, license: "CC-BY-4.0" });
    expect(customLicense.license).toBe("CC-BY-4.0");
  });

  it("rejects malformed manifests", () => {
    expect(() => parseBackgroundManifest(null)).toThrow(/inválido/);
    expect(() => parseBackgroundManifest({ version: "1", items: [] })).toThrow(/incompleto/);
    expect(() => parseBackgroundManifest({ version: 1, items: {} })).toThrow(/incompleto/);
    expect(() => parseBackgroundManifest({ version: 1, items: [null] })).toThrow(/posición 0/);

    for (const field of [
      "id",
      "name",
      "description",
      "thumb",
      "src",
      "license",
      "licenseUrl",
      "author",
      "attribution",
    ]) {
      const item = { ...validItem, [field]: "  " } as Record<string, unknown>;
      expect(() => parseBackgroundManifest({ version: 1, items: [item] })).toThrow(
        new RegExp(field),
      );
      delete item[field];
      expect(() => parseBackgroundManifest({ version: 1, items: [item] })).toThrow(
        new RegExp(field),
      );
    }

    expect(() => parseBackgroundManifest({ version: 1, items: [validItem, validItem] })).toThrow(
      /duplicado/,
    );
    expect(() =>
      parseBackgroundManifest({ version: 1, items: [{ ...validItem, width: 0 }] }),
    ).toThrow(/Dimensiones/);
    expect(() =>
      parseBackgroundManifest({ version: 1, items: [{ ...validItem, height: "10" }] }),
    ).toThrow(/Dimensiones/);
    expect(() =>
      parseBackgroundManifest({ version: 1, items: [{ ...validItem, tags: "paper" }] }),
    ).toThrow(/Tags/);
    expect(() =>
      parseBackgroundManifest({ version: 1, items: [{ ...validItem, tags: [1] }] }),
    ).toThrow(/Tags/);
  });

  it("finds library items by id and builds backgrounds", () => {
    expect(getLibraryItem("paper")?.name).toBe("Papel");
    expect(getLibraryItem("missing")).toBeUndefined();
    expect(libraryBackground("paper")).toEqual({ kind: "library", id: "paper", fit: "cover" });
    expect(libraryBackground("paper", "contain")).toEqual({
      kind: "library",
      id: "paper",
      fit: "contain",
    });
  });
});
