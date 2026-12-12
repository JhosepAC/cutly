import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/page";

describe("HomePage", () => {
  it("renders the skeleton heading", () => {
    render(<HomePage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Quita el fondo. Compón el encuadre.",
    );
  });

  it("links to the health endpoint", () => {
    render(<HomePage />);

    expect(screen.getByRole("link", { name: "/api/v1/health" })).toHaveAttribute(
      "href",
      "/api/v1/health",
    );
  });
});
