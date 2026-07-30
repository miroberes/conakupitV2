import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CategoryGroup from "./CategoryGroup";

function renderGroup(props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <CategoryGroup category="Mliečne" {...props}>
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

  it("does not show a rename control when canRenameCategory is false", () => {
    renderGroup({ canRenameCategory: false });
    expect(
      screen.queryByRole("button", { name: "premenovať kategóriu" }),
    ).not.toBeInTheDocument();
  });

  it("shows a rename control when canRenameCategory is true", () => {
    renderGroup({ canRenameCategory: true });
    expect(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    ).toBeInTheDocument();
  });

  it("renames the category and calls onRenameCategory with the trimmed value", async () => {
    const onRenameCategory = vi.fn().mockResolvedValue(true);
    renderGroup({ canRenameCategory: true, onRenameCategory });

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    const input = screen.getByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "  Chladené  ");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onRenameCategory).toHaveBeenCalledWith("Mliečne", "Chladené");
  });

  it("cancels an in-progress rename without calling onRenameCategory", async () => {
    const onRenameCategory = vi.fn();
    renderGroup({ canRenameCategory: true, onRenameCategory });

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onRenameCategory).not.toHaveBeenCalled();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("shows an error and does not call onRenameCategory for a too-short name", async () => {
    const onRenameCategory = vi.fn();
    renderGroup({ canRenameCategory: true, onRenameCategory });

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    const input = screen.getByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onRenameCategory).not.toHaveBeenCalled();
  });

  it("does not call onRenameCategory when the name is unchanged", async () => {
    const onRenameCategory = vi.fn();
    renderGroup({ canRenameCategory: true, onRenameCategory });

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onRenameCategory).not.toHaveBeenCalled();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });
});
