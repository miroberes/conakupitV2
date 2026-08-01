import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import theme from "../../theme";
import CatalogSection from "./CatalogSection";

function renderSection(props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <CatalogSection title="Môj katalóg" {...props}>
        <div>Mlieko</div>
      </CatalogSection>
    </ThemeProvider>,
  );
}

describe("CatalogSection", () => {
  it("renders the title", () => {
    renderSection();
    expect(screen.getByText("Môj katalóg")).toBeInTheDocument();
  });

  it("starts collapsed, hiding its children", () => {
    renderSection();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("expands to show children when the title is clicked", async () => {
    renderSection();
    await userEvent.click(screen.getByText("Môj katalóg"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("collapses again on a second click", async () => {
    renderSection();
    await userEvent.click(screen.getByText("Môj katalóg"));
    await userEvent.click(screen.getByText("Môj katalóg"));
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

  it("expands automatically when forceOpenSignal changes", () => {
    const { rerender } = render(
      <ThemeProvider theme={theme}>
        <CatalogSection title="Môj katalóg" forceOpenSignal={0}>
          <div>Mlieko</div>
        </CatalogSection>
      </ThemeProvider>,
    );
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();

    rerender(
      <ThemeProvider theme={theme}>
        <CatalogSection title="Môj katalóg" forceOpenSignal={1}>
          <div>Mlieko</div>
        </CatalogSection>
      </ThemeProvider>,
    );
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });
});
