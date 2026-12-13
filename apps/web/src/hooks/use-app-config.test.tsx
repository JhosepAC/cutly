import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAppConfig } from "@/lib/config/schema";

const { fetchAppConfig } = vi.hoisted(() => ({ fetchAppConfig: vi.fn() }));

vi.mock("@/lib/config/client", () => ({ fetchAppConfig }));

const { useAppConfig } = await import("@/hooks/use-app-config");

describe("useAppConfig", () => {
  beforeEach(() => {
    fetchAppConfig.mockReset();
  });

  it("loads the configuration", async () => {
    fetchAppConfig.mockResolvedValue(defaultAppConfig);

    const { result } = renderHook(() => useAppConfig());

    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.config).toEqual(defaultAppConfig);
    expect(result.current.error).toBeNull();
  });

  it("falls back to safe defaults and exposes the error", async () => {
    fetchAppConfig.mockRejectedValue(new Error("sin red"));

    const { result } = renderHook(() => useAppConfig());

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.config).toEqual(defaultAppConfig);
    expect(result.current.error).toBe("sin red");
  });

  it("reloads on demand", async () => {
    fetchAppConfig.mockResolvedValue(defaultAppConfig);
    const { result } = renderHook(() => useAppConfig());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    act(() => {
      result.current.reload();
    });

    await waitFor(() => expect(fetchAppConfig).toHaveBeenCalledTimes(2));
  });
});
