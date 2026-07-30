import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import theme from "../../theme";
import CategoryGroup from "./CategoryGroup";

function renderGroup() {
  render(
    <ThemeProvider theme={theme}>
      <CategoryGroup category="Mliečne">
        <div>Mlieko</div>
      </CategoryGroup>
    </ThemeProvider>,
  );
}

describe("CategoryGroup", () => {
  it("renders the category heading", () => {
    renderGroup();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("starts collapsed, hiding its children", () => {
    renderGroup();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("expands to show children when the heading is clicked", async () => {
    renderGroup();
    await userEvent.click(screen.getByText("Mliečne"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("collapses again on a second click", async () => {
    renderGroup();
    await userEvent.click(screen.getByText("Mliečne"));
    await userEvent.click(screen.getByText("Mliečne"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });
});
