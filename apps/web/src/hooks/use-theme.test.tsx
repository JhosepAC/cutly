import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTheme } from "@/hooks/use-theme";
import { THEME_STORAGE_KEY } from "@/lib/theme";

type Listener = (event: MediaQueryListEvent) => void;

function installMatchMedia(matches: boolean) {
  const listeners = new Set<Listener>();
  const query = {
    matches,
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
    dispatchEvent: vi.fn(),
  };

  vi.spyOn(window, "matchMedia").mockReturnValue(query as unknown as MediaQueryList);

  return {
    query,
    emit(next: boolean) {
      query.matches = next;
      for (const listener of listeners) {
        listener({ matches: next } as MediaQueryListEvent);
      }
    },
  };
}

describe("useTheme", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("restores the stored preference", async () => {
    installMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");

    const { result } = renderHook(() => useTheme());

    await waitFor(() => expect(result.current.preference).toBe("dark"));
    expect(result.current.resolved).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("cycles and persists the next preference", async () => {
    installMatchMedia(false);
    const { result } = renderHook(() => useTheme());
    await waitFor(() => expect(result.current.preference).toBe("system"));

    act(() => {
      result.current.cycle();
    });
    expect(result.current.preference).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");

    act(() => {
      result.current.cycle();
    });
    expect(result.current.preference).toBe("dark");

    act(() => {
      result.current.cycle();
    });
    expect(result.current.preference).toBe("system");
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("sets an explicit preference and reacts to the system", async () => {
    const media = installMatchMedia(false);
    const { result } = renderHook(() => useTheme());
    await waitFor(() => expect(result.current.preference).toBe("system"));

    act(() => {
      result.current.setPreference("light");
    });
    expect(result.current.resolved).toBe("light");

    act(() => {
      result.current.setPreference("system");
    });
    act(() => {
      media.emit(true);
    });
    expect(result.current.resolved).toBe("dark");
  });

  it("still works when storage is blocked", async () => {
    installMatchMedia(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });

    const { result } = renderHook(() => useTheme());
    await waitFor(() => expect(result.current.preference).toBe("system"));

    act(() => {
      result.current.cycle();
    });

    expect(result.current.preference).toBe("light");
  });
});
