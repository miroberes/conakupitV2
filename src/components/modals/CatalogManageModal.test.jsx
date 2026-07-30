import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CatalogManageModal from "./CatalogManageModal";

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", category: "Mliečne", createdBy: "alice" },
  { id: "2", text: "Chlieb", category: "Pekáreň", createdBy: "bob" },
];

function renderModal(props = {}) {
  const onUpdate = vi.fn().mockResolvedValue(true);
  const onDelete = vi.fn().mockResolvedValue(true);
  const onRenameCategory = vi.fn().mockResolvedValue(true);
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <CatalogManageModal
        visible
        catalogItems={CATALOG_ITEMS}
        canManageCatalogItem={(item) => item.createdBy === "alice"}
        canEditCatalog
        canRenameCategory={false}
        catalogError={null}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onRenameCategory={onRenameCategory}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onUpdate, onDelete, onRenameCategory, onClose };
}

async function expandAll() {
  await userEvent.click(screen.getByText("Mliečne"));
  await userEvent.click(screen.getByText("Pekáreň"));
}

describe("CatalogManageModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows the translated title", () => {
    renderModal();
    expect(screen.getByText("Spravovať katalóg")).toBeInTheDocument();
  });

  it("shows edit/delete controls only for manageable items", async () => {
    renderModal();
    await expandAll();

    expect(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "zmazať položku katalógu" }),
    ).toHaveLength(1);
  });

  it("edits an item's text inline and calls onUpdate", async () => {
    const { onUpdate } = renderModal();
    await expandAll();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    const textInput = screen.getByRole("textbox");
    await userEvent.clear(textInput);
    await userEvent.type(textInput, "Maslo");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onUpdate).toHaveBeenCalledWith("1", { text: "Maslo" });
  });

  it("cancels an in-progress edit without calling onUpdate", async () => {
    const { onUpdate } = renderModal();
    await expandAll();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("hides the rename-category control when canRenameCategory is false", async () => {
    renderModal({ canRenameCategory: false });
    await expandAll();

    expect(
      screen.queryByRole("button", { name: "premenovať kategóriu" }),
    ).not.toBeInTheDocument();
  });

  it("renames a category via the group header and calls onRenameCategory", async () => {
    const { onRenameCategory } = renderModal({ canRenameCategory: true });
    await expandAll();

    const [renameButton] = screen.getAllByRole("button", {
      name: "premenovať kategóriu",
    });
    await userEvent.click(renameButton);
    const categoryInput = screen.getByRole("textbox");
    await userEvent.clear(categoryInput);
    await userEvent.type(categoryInput, "Chladené");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onRenameCategory).toHaveBeenCalledWith("Mliečne", "Chladené");
  });

  it("confirms and deletes a manageable item", async () => {
    const { onDelete } = renderModal();
    await expandAll();

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať položku katalógu" }),
    );
    expect(
      screen.getByText("Mlieko", { selector: "strong" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zmazať"));

    expect(onDelete).toHaveBeenCalledWith("1");
  });

  it("shows the disabled notice when canEditCatalog is false", () => {
    renderModal({ canEditCatalog: false });
    expect(
      screen.getByText("Vaše úpravy katalógu boli dočasne pozastavené."),
    ).toBeInTheDocument();
  });

  it("shows catalogError inline when present", () => {
    renderModal({ catalogError: "permission denied" });
    expect(screen.getByText(/permission denied/)).toBeInTheDocument();
  });

  it("calls onClose when the close button is clicked", async () => {
    const { onClose } = renderModal();
    await userEvent.click(screen.getByText("Zatvoriť"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
