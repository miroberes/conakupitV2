import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CategoryGroup from "./CategoryGroup";

const CATEGORY = {
  id: "cat-1",
  name: "Mliečne",
  createdBy: "alice",
  isSystem: false,
};

function renderGroup(props = {}) {
  const onRename = vi.fn().mockResolvedValue(true);
  const onRequestDelete = vi.fn();
  const onAddItem = vi.fn().mockResolvedValue(true);
  const onToggle = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <CategoryGroup
        category={CATEGORY}
        canManage={false}
        open={false}
        onToggle={onToggle}
        onRename={onRename}
        onRequestDelete={onRequestDelete}
        onAddItem={onAddItem}
        {...props}
      >
        <div>Mlieko</div>
      </CategoryGroup>
    </ThemeProvider>,
  );
  return { onRename, onRequestDelete, onAddItem, onToggle };
}

describe("CategoryGroup", () => {
  it("renders the category heading", () => {
    renderGroup();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("hides its children when closed", () => {
    renderGroup({ open: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows its children when open", () => {
    renderGroup({ open: true });
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("calls onToggle when the heading is clicked, instead of managing its own open state", async () => {
    const { onToggle } = renderGroup({ open: false });
    await userEvent.click(screen.getByText("Mliečne"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows a padlock and no management controls when canManage is false", () => {
    renderGroup({ canManage: false });
    expect(
      screen.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "premenovať kategóriu" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "zmazať kategóriu" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "pridať položku do kategórie" }),
    ).not.toBeInTheDocument();
  });

  it("hides the padlock when canManage is false but locked is explicitly false", () => {
    renderGroup({ canManage: false, locked: false });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows rename, delete, and add-item controls when canManage is true", () => {
    renderGroup({ canManage: true });
    expect(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "zmazať kategóriu" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "pridať položku do kategórie" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("calls onRequestDelete when the delete icon is clicked", async () => {
    const { onRequestDelete } = renderGroup({ canManage: true });
    await userEvent.click(
      screen.getByRole("button", { name: "zmazať kategóriu" }),
    );
    expect(onRequestDelete).toHaveBeenCalledTimes(1);
  });

  it("renames the category and calls onRename with the trimmed value", async () => {
    const { onRename } = renderGroup({ canManage: true });

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    const input = screen.getByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "  Chladené  ");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onRename).toHaveBeenCalledWith("Chladené");
  });

  it("cancels an in-progress rename without calling onRename", async () => {
    const { onRename } = renderGroup({ canManage: true });

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("shows an error and does not call onRename for a too-short name", async () => {
    const { onRename } = renderGroup({ canManage: true });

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
    expect(onRename).not.toHaveBeenCalled();
  });

  it("shows the item count next to the heading when provided", () => {
    renderGroup({ itemCount: 2 });
    expect(screen.getByText("Mliečne (2)")).toBeInTheDocument();
  });

  it("does not show an item count when it is not provided", () => {
    renderGroup();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("keeps the category name visible while adding a new item", async () => {
    renderGroup({ canManage: true });

    await userEvent.click(
      screen.getByRole("button", { name: "pridať položku do kategórie" }),
    );

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("adds a new item and calls onAddItem with the trimmed text", async () => {
    const { onAddItem } = renderGroup({ canManage: true });

    await userEvent.click(
      screen.getByRole("button", { name: "pridať položku do kategórie" }),
    );
    const input = screen.getByRole("textbox");
    await userEvent.type(input, "  Jogurt  ");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onAddItem).toHaveBeenCalledWith("Jogurt");
  });

  it("shows an error and does not call onAddItem for empty text", async () => {
    const { onAddItem } = renderGroup({ canManage: true });

    await userEvent.click(
      screen.getByRole("button", { name: "pridať položku do kategórie" }),
    );
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText("Položka zoznamu neobsahuje žiadny text"),
    ).toBeInTheDocument();
    expect(onAddItem).not.toHaveBeenCalled();
  });
});
