import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import theme from "../../theme";
import CatalogSection from "./CatalogSection";

function renderSection() {
  render(
    <ThemeProvider theme={theme}>
      <CatalogSection title="Môj katalóg">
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
});
