import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GlobalError from "@/app/global-error";

describe("GlobalError", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders a standalone document with retry", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reset = vi.fn();
    const error = Object.assign(new Error("boom"), { digest: "global-1" });

    render(<GlobalError error={error} reset={reset} />);

    expect(screen.getByRole("heading", { name: "Cutly no pudo cargar" })).toBeInTheDocument();
    expect(screen.getByText(/Referencia: global-1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
