import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import CatalogSection from "./CatalogSection";

function renderSection(props = {}) {
  const onToggle = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <CatalogSection
        title="Môj katalóg"
        open={false}
        onToggle={onToggle}
        {...props}
      >
        <div>Mlieko</div>
      </CatalogSection>
    </ThemeProvider>,
  );
  return { onToggle };
}

describe("CatalogSection", () => {
  it("renders the title", () => {
    renderSection();
    expect(screen.getByText("Môj katalóg")).toBeInTheDocument();
  });

  it("hides its children when closed", () => {
    renderSection({ open: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows its children when open", () => {
    renderSection({ open: true });
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("calls onToggle when the title is clicked, instead of managing its own open state", async () => {
    const { onToggle } = renderSection({ open: false });
    await userEvent.click(screen.getByText("Môj katalóg"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows the count next to the title when provided", () => {
    renderSection({ count: 3 });
    expect(screen.getByText("Môj katalóg (3)")).toBeInTheDocument();
  });

  it("does not show a count when it is not provided", () => {
    renderSection();
    expect(screen.getByText("Môj katalóg")).toBeInTheDocument();
  });
});
