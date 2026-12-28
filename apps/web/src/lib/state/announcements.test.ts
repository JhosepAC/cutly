import { describe, expect, it } from "vitest";
import { announcementFor } from "@/lib/state/announcements";
import { processErrorCopy } from "@/lib/state/error-messages";
import {
  makeCompositionFields,
  processingStages,
  stageLabels,
  type WorkspaceState,
} from "@/lib/state/machine";
import { makeSourceImage } from "@/test-support/images";

const image = makeSourceImage({ name: "retrato.png" });
const composition = { image, ...makeCompositionFields() };

describe("announcementFor", () => {
  it("announces images, compositions and exports without percentages", () => {
    const states: readonly WorkspaceState[] = [
      { status: "idle" },
      { status: "validating", file: { name: "retrato.png", bytes: 100 } },
      { status: "invalid", file: { name: "retrato.png", bytes: 100 }, reason: "format" },
      { status: "ready", image },
      { status: "result", ...composition },
      { status: "editing", ...composition },
      { status: "comparing", ...composition },
      { status: "exporting", ...composition, progress: 10 },
      { status: "exported", ...composition },
    ];

    for (const state of states) {
      const message = announcementFor(state);
      expect(message.length).toBeGreaterThan(0);
      expect(message).not.toContain("%");
    }
    expect(announcementFor({ status: "ready", image })).toContain("Imagen validada");
    expect(announcementFor({ status: "comparing", ...composition })).toContain(
      "Comparando antes y después",
    );
  });

  it("announces each processing stage by name and position, never by percentage", () => {
    const seen: string[] = [];
    for (const [index, stage] of processingStages.entries()) {
      const message = announcementFor({
        status: "processing",
        image,
        stage,
        longRunning: false,
      });
      expect(message).toContain(
        `Etapa ${index + 1} de ${processingStages.length}: ${stageLabels[stage]}`,
      );
      expect(message).toContain("Puedes cancelar y conservar la imagen");
      expect(message).not.toContain("%");
      seen.push(message);
    }
    expect(new Set(seen).size).toBe(processingStages.length);

    const slow = announcementFor({
      status: "processing",
      image,
      stage: "removing",
      longRunning: true,
    });
    expect(slow).toContain("Está tardando un poco más de lo habitual");
  });

  it("uses the mapped error copy in the live announcement", () => {
    for (const code of ["processing_failed", "timeout", "server_error", "network"] as const) {
      const error = { code, requestId: "req_1" };
      const copy = processErrorCopy(error);
      const message = announcementFor({ status: "error", image, error });
      expect(message).toContain("El recorte no terminó");
      expect(message).toContain(copy.title);
      expect(message).toContain(copy.body);
    }
  });

  it("announces rate limits, offline, unsaved and ignores export progress changes", () => {
    expect(
      announcementFor({ status: "rateLimited", image, retryAt: Date.now() + 10_000 }),
    ).toContain("Límite temporal activo");
    expect(
      announcementFor({ status: "offline", returnTo: { status: "result", ...composition } }),
    ).toContain("Sin conexión");
    expect(
      announcementFor({
        status: "unsaved",
        returnTo: { status: "editing", ...composition, dirty: true },
      }),
    ).toContain("cambios sin descargar");

    expect(announcementFor({ status: "exporting", ...composition, progress: 10 })).toBe(
      announcementFor({ status: "exporting", ...composition, progress: 90 }),
    );
  });
});
