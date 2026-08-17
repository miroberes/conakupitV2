import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CatalogManageModal from "./CatalogManageModal";

const MLIECNE = {
  id: "cat-1",
  name: "Mliečne",
  createdBy: "alice",
  isSystem: false,
};
const NOVINKY = {
  id: "cat-3",
  name: "Novinky",
  createdBy: "admin",
  isSystem: true,
};
const IN_ = { id: "cat-2", name: "Iné", createdBy: "bob", isSystem: false };

const CATEGORIES = [MLIECNE, NOVINKY];

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "alice" },
  { id: "2", text: "Zľava týždňa", categoryId: "cat-3", createdBy: "admin" },
];

function renderModal(props = {}) {
  const onUpdate = vi.fn().mockResolvedValue(true);
  const onDelete = vi.fn().mockResolvedValue(true);
  const onCreateCategory = vi.fn().mockResolvedValue(true);
  const onRenameCategory = vi.fn().mockResolvedValue(true);
  const onDeleteCategory = vi.fn().mockResolvedValue(true);
  const onAddItemToCategory = vi.fn().mockResolvedValue(true);
  const onMoveItemToCategory = vi.fn().mockResolvedValue(true);
  const onClose = vi.fn();
  const canDeleteCategory =
    props.canDeleteCategory ?? vi.fn().mockReturnValue(true);
  const resolveOwnCategoryId =
    props.resolveOwnCategoryId ?? vi.fn().mockResolvedValue("cat-1");
  render(
    <ThemeProvider theme={theme}>
      <CatalogManageModal
        visible
        catalogItems={CATALOG_ITEMS}
        categories={CATEGORIES}
        currentUserId="alice"
        canManageCatalogItem={(item) => item.createdBy === "alice"}
        canManageCategory={(category) => category.createdBy === "alice"}
        canDeleteCategory={canDeleteCategory}
        isAdmin={false}
        catalogError={null}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onCreateCategory={onCreateCategory}
        onRenameCategory={onRenameCategory}
        onDeleteCategory={onDeleteCategory}
        onAddItemToCategory={onAddItemToCategory}
        onMoveItemToCategory={onMoveItemToCategory}
        resolveOwnCategoryId={resolveOwnCategoryId}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return {
    onUpdate,
    onDelete,
    onCreateCategory,
    onRenameCategory,
    onDeleteCategory,
    onAddItemToCategory,
    onMoveItemToCategory,
    resolveOwnCategoryId,
    onClose,
    canDeleteCategory,
  };
}

async function expandMyCatalog() {
  await userEvent.click(screen.getByText(/^Môj katalóg/));
  await userEvent.click(screen.getByText(/^Mliečne/));
}

async function expandSystemCatalog() {
  await userEvent.click(screen.getByText(/^Systémový katalóg/));
  await userEvent.click(screen.getByText(/^Novinky/));
}

describe("CatalogManageModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Môj katalóg")).not.toBeInTheDocument();
  });

  it("shows the translated title", () => {
    renderModal();
    expect(screen.getByText("Spravovať katalóg")).toBeInTheDocument();
  });

  it("splits categories into 'My catalog' and 'System catalog' sections, each showing its category count", async () => {
    renderModal({ isAdmin: true, currentUserId: "admin" });
    expect(screen.getByText("Môj katalóg (0)")).toBeInTheDocument();
    expect(screen.getByText("Systémový katalóg (1)")).toBeInTheDocument();
  });

  it("hides the system-catalog section for a non-admin even when it has items", () => {
    renderModal();
    expect(screen.queryByText(/Systémový katalóg/)).not.toBeInTheDocument();
  });

  it("hides categories owned by other (non-system) users entirely", async () => {
    renderModal({ categories: [...CATEGORIES, IN_] });
    await expandMyCatalog();
    expect(screen.queryByText("Iné")).not.toBeInTheDocument();
  });

  it("keeps only one catalog section open at a time", async () => {
    renderModal({ isAdmin: true });

    await userEvent.click(screen.getByText(/^Môj katalóg/));
    expect(screen.getByText(/^Mliečne/)).toBeInTheDocument();

    await userEvent.click(screen.getByText(/^Systémový katalóg/));
    expect(screen.queryByText(/^Mliečne/)).not.toBeInTheDocument();
    expect(screen.getByText(/^Novinky/)).toBeInTheDocument();
  });

  it("keeps only one category open at a time within a section", async () => {
    const PEKAREN = {
      id: "cat-4",
      name: "Pekáreň",
      createdBy: "alice",
      isSystem: false,
    };
    renderModal({
      categories: [...CATEGORIES, PEKAREN],
      catalogItems: [
        ...CATALOG_ITEMS,
        { id: "3", text: "Chlieb", categoryId: "cat-4", createdBy: "alice" },
      ],
    });
    await expandMyCatalog();

    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText(/^Pekáreň/));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("shows edit/delete controls only for manageable items", async () => {
    renderModal({ isAdmin: true });
    await expandMyCatalog();

    expect(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "zmazať položku katalógu" }),
    ).toHaveLength(1);

    // Only one catalog section can be open at a time, so opening the
    // system one closes "Môj katalóg" - its (non-manageable) item never
    // gets edit/delete controls anyway.
    await expandSystemCatalog();

    expect(
      screen.queryByRole("button", { name: "upraviť položku katalógu" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "zmazať položku katalógu" }),
    ).not.toBeInTheDocument();
  });

  it("edits an item's text inline and calls onUpdate", async () => {
    const { onUpdate } = renderModal();
    await expandMyCatalog();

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
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("shows a padlock on the system category and controls on the user's own", async () => {
    renderModal({ isAdmin: true });

    await userEvent.click(screen.getByText(/^Môj katalóg/));
    expect(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText(/^Systémový katalóg/));
    expect(
      screen.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toBeInTheDocument();
  });

  it("renames a category via its own controls and calls onRenameCategory", async () => {
    const { onRenameCategory } = renderModal();
    await userEvent.click(screen.getByText(/^Môj katalóg/));

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    const categoryInput = screen.getByRole("textbox");
    await userEvent.clear(categoryInput);
    await userEvent.type(categoryInput, "Chladené");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onRenameCategory).toHaveBeenCalledWith("cat-1", "Chladené");
  });

  it("requests category deletion and confirms via the delete modal", async () => {
    const { onDeleteCategory } = renderModal();
    await userEvent.click(screen.getByText(/^Môj katalóg/));

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať kategóriu" }),
    );
    expect(
      screen.getByText("Mliečne", { selector: "strong" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByText("Zmazať", { exact: true }));

    expect(onDeleteCategory).toHaveBeenCalledWith("cat-1");
  });

  it("does not open the delete confirmation when canDeleteCategory returns false", async () => {
    const { onDeleteCategory } = renderModal({
      canDeleteCategory: vi.fn().mockReturnValue(false),
    });
    await userEvent.click(screen.getByText(/^Môj katalóg/));

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať kategóriu" }),
    );

    expect(
      screen.queryByText("Mliečne", { selector: "strong" }),
    ).not.toBeInTheDocument();
    expect(onDeleteCategory).not.toHaveBeenCalled();
  });

  it("adds a new item to a manageable category and calls onAddItemToCategory", async () => {
    const { onAddItemToCategory } = renderModal();
    await userEvent.click(screen.getByText(/^Môj katalóg/));

    await userEvent.click(
      screen.getByRole("button", { name: "pridať položku do kategórie" }),
    );
    const itemInput = screen.getByRole("textbox");
    await userEvent.type(itemInput, "Maslo");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onAddItemToCategory).toHaveBeenCalledWith("cat-1", "Maslo");
  });

  it("keeps the item's own name visible while the move-to-category form is open", async () => {
    renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("excludes the item's own category from the move-to suggestion chips", async () => {
    const ZELENINA = {
      id: "cat-4",
      name: "Zelenina",
      createdBy: "alice",
      isSystem: false,
    };
    renderModal({ categories: [...CATEGORIES, ZELENINA] });
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );

    expect(
      screen.queryByRole("button", { name: "Mliečne" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Zelenina" }),
    ).toBeInTheDocument();
  });

  it("moves an item to a new (existing) category and calls onMoveItemToCategory", async () => {
    const { onMoveItemToCategory } = renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onMoveItemToCategory).toHaveBeenCalledWith("1", "cat-1");
  });

  it("shows an error and does not call onMoveItemToCategory for a too-short category name", async () => {
    const { onMoveItemToCategory } = renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onMoveItemToCategory).not.toHaveBeenCalled();
  });

  it("cancels an in-progress move without calling onMoveItemToCategory", async () => {
    const { onMoveItemToCategory } = renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onMoveItemToCategory).not.toHaveBeenCalled();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("closes an open category rename form when an item's edit form is opened", async () => {
    renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );
    expect(screen.getByDisplayValue("Mliečne")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );

    expect(screen.queryByDisplayValue("Mliečne")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Mlieko")).toBeInTheDocument();
  });

  it("closes an open item edit form when a category rename form is opened", async () => {
    renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    expect(screen.getByDisplayValue("Mlieko")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "premenovať kategóriu" }),
    );

    expect(screen.queryByDisplayValue("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Mliečne")).toBeInTheDocument();
  });

  it("closes an open item move form when a category add-item form is opened", async () => {
    renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );
    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "pridať položku do kategórie" }),
    );

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("only shows the move-to-category icon for items the user can manage", async () => {
    renderModal({ isAdmin: true });
    await expandMyCatalog();

    expect(
      screen.getAllByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    ).toHaveLength(1);

    await expandSystemCatalog();

    expect(
      screen.queryByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    ).not.toBeInTheDocument();
  });

  it("shows each category's item count next to its name", async () => {
    renderModal();
    await expandMyCatalog();

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
  });

  it("creates a new (non-system) category via the new-category form", async () => {
    const { onCreateCategory } = renderModal();

    await userEvent.click(screen.getByText("+ Nová kategória"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Vytvoriť kategóriu"));

    expect(onCreateCategory).toHaveBeenCalledWith("Ovocie", false);
  });

  it("expands 'My catalog' automatically after creating a category in it", async () => {
    renderModal();

    await userEvent.click(screen.getByText("+ Nová kategória"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Vytvoriť kategóriu"));

    expect(screen.getByText(/^Mliečne/)).toBeInTheDocument();
  });

  it("expands 'System catalog' automatically after creating a system category in it", async () => {
    renderModal({
      isAdmin: true,
      currentUserId: "admin",
      canManageCategory: () => true,
    });

    await userEvent.click(screen.getByText("+ Nová kategória"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Akcie");
    await userEvent.click(screen.getByLabelText("Systémová kategória"));
    await userEvent.click(screen.getByText("Vytvoriť kategóriu"));

    expect(screen.getByText(/^Novinky/)).toBeInTheDocument();
  });

  it("shows an error and does not call onCreateCategory for a too-short name", async () => {
    const { onCreateCategory } = renderModal();

    await userEvent.click(screen.getByText("+ Nová kategória"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Vytvoriť kategóriu"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onCreateCategory).not.toHaveBeenCalled();
  });

  it("does not show the system-category checkbox for non-admins", async () => {
    renderModal({ isAdmin: false });
    await userEvent.click(screen.getByText("+ Nová kategória"));
    expect(screen.queryByText("Systémová kategória")).not.toBeInTheDocument();
  });

  it("shows the system-category checkbox for admins and includes it in onCreateCategory", async () => {
    const { onCreateCategory } = renderModal({
      isAdmin: true,
      currentUserId: "admin",
      canManageCategory: () => true,
    });

    await userEvent.click(screen.getByText("+ Nová kategória"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Akcie");
    await userEvent.click(screen.getByLabelText("Systémová kategória"));
    await userEvent.click(screen.getByText("Vytvoriť kategóriu"));

    expect(onCreateCategory).toHaveBeenCalledWith("Akcie", true);
  });

  it("hides the system-catalog section for a non-admin when there are no system categories", () => {
    renderModal({ categories: [MLIECNE] });
    expect(screen.queryByText("Systémový katalóg")).not.toBeInTheDocument();
  });

  it("shows the system-catalog section for an admin even with no system categories yet", () => {
    renderModal({
      categories: [MLIECNE],
      isAdmin: true,
      currentUserId: "admin",
    });
    expect(screen.getByText("Systémový katalóg (0)")).toBeInTheDocument();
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

  it("shows a flat list of matches while searching, each with its category label", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mli",
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("no longer matches purely on the owning category's name", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mliečne",
    );

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("keeps the edit action working on a search result", async () => {
    const { onUpdate } = renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mlieko",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    const textInput = screen.getByRole("textbox");
    await userEvent.clear(textInput);
    await userEvent.type(textInput, "Maslo");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onUpdate).toHaveBeenCalledWith("1", { text: "Maslo" });
  });

  it("keeps the move-to-category action working on a search result", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mlieko",
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );

    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("keeps the delete action working on a search result", async () => {
    const { onDelete } = renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mlieko",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať položku katalógu" }),
    );
    await userEvent.click(screen.getByText("Zmazať", { exact: true }));

    expect(onDelete).toHaveBeenCalledWith("1");
  });

  it("excludes system-category items from search results for a non-admin, even when they match", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Zľava",
    );

    expect(screen.queryByText("Zľava týždňa")).not.toBeInTheDocument();
  });

  it("includes system-category items in search results for an admin", async () => {
    renderModal({ isAdmin: true, currentUserId: "admin" });
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Zľava",
    );

    expect(screen.getByText("Zľava týždňa")).toBeInTheDocument();
  });

  it("shows a no-results message when the search matches nothing", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "zzz-nonexistent",
    );

    expect(
      screen.getByText("Žiadne položky nezodpovedajú hľadaniu"),
    ).toBeInTheDocument();
  });

  it("restores the section/category that was open before searching, once the search box is cleared", async () => {
    renderModal();
    await expandMyCatalog();

    const searchInput = screen.getByPlaceholderText("Hľadať v katalógu");
    await userEvent.type(searchInput, "Mlieko");
    expect(screen.queryByText(/^Mliečne \(/)).not.toBeInTheDocument();

    await userEvent.clear(searchInput);

    expect(screen.getByText(/^Mliečne \(/)).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
