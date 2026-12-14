import { beforeEach, describe, expect, it } from "vitest";
import {
  clearPendingUpload,
  hasPendingUpload,
  stashPendingUpload,
  takePendingUpload,
} from "@/lib/image/pending-upload";

function file(name: string): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: "image/png" });
}

describe("pending upload bridge", () => {
  beforeEach(() => clearPendingUpload());

  it("starts empty", () => {
    expect(hasPendingUpload()).toBe(false);
    expect(takePendingUpload()).toBeNull();
  });

  it("stashes a file until the workspace takes it", () => {
    const pending = file("landing.png");
    stashPendingUpload(pending);

    expect(hasPendingUpload()).toBe(true);
    expect(takePendingUpload()).toBe(pending);
    expect(hasPendingUpload()).toBe(false);
  });

  it("consumes the file only once", () => {
    stashPendingUpload(file("uno.png"));
    expect(takePendingUpload()?.name).toBe("uno.png");
    expect(takePendingUpload()).toBeNull();
  });

  it("keeps only the latest selection", () => {
    stashPendingUpload(file("vieja.png"));
    stashPendingUpload(file("nueva.png"));

    expect(takePendingUpload()?.name).toBe("nueva.png");
  });

  it("can be cleared without consuming", () => {
    stashPendingUpload(file("descartada.png"));
    clearPendingUpload();

    expect(hasPendingUpload()).toBe(false);
    expect(takePendingUpload()).toBeNull();
  });
});
