import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CatalogPickerModal from "./CatalogPickerModal";

const CATEGORIES = [
  { id: "cat-1", name: "Mliečne", createdBy: "alice", isSystem: false },
  { id: "cat-2", name: "Pekáreň", createdBy: "alice", isSystem: false },
  { id: "cat-3", name: "Novinky", createdBy: "admin", isSystem: true },
  { id: "cat-4", name: "Iné", createdBy: "bob", isSystem: false },
];

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", categoryId: "cat-1" },
  { id: "2", text: "Chlieb", categoryId: "cat-2" },
  { id: "3", text: "Jogurt", categoryId: "cat-1" },
  { id: "4", text: "Sviečka", categoryId: "cat-4" },
];

function renderModal(onPick = vi.fn(), props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <CatalogPickerModal
        visible
        catalogItems={CATALOG_ITEMS}
        categories={CATEGORIES}
        currentUserId="alice"
        onPick={onPick}
        onClose={() => {}}
        onManage={() => {}}
        {...props}
      />
    </ThemeProvider>,
  );
  return onPick;
}

async function expandMyCatalog() {
  await userEvent.click(screen.getByText(/^Môj katalóg/));
}

describe("CatalogPickerModal", () => {
  it("renders nothing when not visible", () => {
    renderModal(vi.fn(), { visible: false });
    expect(screen.queryByText(/^Môj katalóg/)).not.toBeInTheDocument();
  });

  it("groups the user's own categories under 'My catalog', collapsed by default", async () => {
    renderModal();
    expect(screen.getByText(/^Môj katalóg/)).toBeInTheDocument();
    expect(screen.queryByText(/^Mliečne/)).not.toBeInTheDocument();

    await expandMyCatalog();

    expect(screen.getByText(/^Mliečne/)).toBeInTheDocument();
    expect(screen.getByText(/^Pekáreň/)).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("hides categories owned by other (non-system) users entirely", async () => {
    renderModal();
    await expandMyCatalog();
    expect(screen.queryByText("Iné")).not.toBeInTheDocument();
    expect(screen.queryByText("Sviečka")).not.toBeInTheDocument();
  });

  it("omits categories with no items, e.g. an empty system category", () => {
    renderModal();
    expect(screen.queryByText("Systémový katalóg")).not.toBeInTheDocument();
  });

  it("still shows an empty category the user created, with a zero count", async () => {
    renderModal(vi.fn(), {
      categories: [
        ...CATEGORIES,
        { id: "cat-5", name: "Zelenina", createdBy: "alice", isSystem: false },
      ],
    });
    await expandMyCatalog();
    expect(screen.getByText("Zelenina (0)")).toBeInTheDocument();
  });

  it("shows a padlock only in the system-catalog section, not in my-catalog", async () => {
    renderModal(vi.fn(), {
      catalogItems: [
        ...CATALOG_ITEMS,
        { id: "5", text: "Zľava týždňa", categoryId: "cat-3" },
      ],
    });
    const lockedLabel = "Túto kategóriu môže upravovať iba jej správca";

    await expandMyCatalog();
    expect(
      screen.queryByRole("img", { name: lockedLabel }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByText(/^Systémový katalóg/));
    expect(screen.getByRole("img", { name: lockedLabel })).toBeInTheDocument();
  });

  it("expands a category on click to reveal its items", async () => {
    renderModal();
    await expandMyCatalog();

    await userEvent.click(screen.getByText(/^Mliečne/));

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("calls onPick with the tapped item", async () => {
    const onPick = renderModal();
    await expandMyCatalog();

    await userEvent.click(screen.getByText(/^Mliečne/));
    await userEvent.click(screen.getByText("Jogurt"));

    expect(onPick).toHaveBeenCalledWith(CATALOG_ITEMS[2]);
  });

  it("keeps only one category open at a time within a section", async () => {
    renderModal();
    await expandMyCatalog();

    await userEvent.click(screen.getByText(/^Mliečne/));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText(/^Pekáreň/));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("keeps only one catalog section open at a time", async () => {
    renderModal(vi.fn(), {
      catalogItems: [
        ...CATALOG_ITEMS,
        { id: "5", text: "Zľava týždňa", categoryId: "cat-3" },
      ],
    });

    await userEvent.click(screen.getByText(/^Môj katalóg/));
    expect(screen.getByText(/^Mliečne/)).toBeInTheDocument();

    await userEvent.click(screen.getByText(/^Systémový katalóg/));
    expect(screen.queryByText(/^Mliečne/)).not.toBeInTheDocument();
    expect(screen.getByText(/^Novinky/)).toBeInTheDocument();
  });

  it("renders no error text when errorMessage is not set", () => {
    renderModal();
    expect(screen.queryByText(/Chyba/)).not.toBeInTheDocument();
  });

  it("renders the errorMessage inline when set", () => {
    renderModal(vi.fn(), {
      errorMessage: "Táto položka sa už v zozname nachádza",
    });
    expect(
      screen.getByText(/Táto položka sa už v zozname nachádza/),
    ).toBeInTheDocument();
  });

  it("shows the translated modal title and close button", () => {
    renderModal();
    expect(screen.getByText("Vybrať z katalógu")).toBeInTheDocument();
    expect(screen.getByText("Zatvoriť")).toBeInTheDocument();
  });

  it("calls onManage when the manage link is clicked", async () => {
    const onManage = vi.fn();
    renderModal(vi.fn(), { onManage });

    await userEvent.click(screen.getByText("Spravovať katalóg"));

    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it("shows a flat list of matches while searching, each with its category label", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Jog",
    );

    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("no longer matches purely on the owning category's name", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mliečne",
    );

    // Neither item's own text begins with "Mliečne" - category-name-only
    // matching was dropped.
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Jogurt")).not.toBeInTheDocument();
  });

  it("calls onPick when a search result is clicked", async () => {
    const onPick = renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Jogurt",
    );

    await userEvent.click(screen.getByText("Jogurt"));

    expect(onPick).toHaveBeenCalledWith(CATALOG_ITEMS[2]);
  });

  it("reverts to the accordion when the search box is cleared", async () => {
    renderModal();
    const searchInput = screen.getByPlaceholderText("Hľadať v katalógu");
    await userEvent.type(searchInput, "Jogurt");
    expect(screen.queryByText(/^Môj katalóg/)).not.toBeInTheDocument();

    await userEvent.clear(searchInput);

    expect(screen.getByText(/^Môj katalóg/)).toBeInTheDocument();
    expect(screen.queryByText("Jogurt")).not.toBeInTheDocument();
  });

  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const onClose = vi.fn();
    renderModal(vi.fn(), { onClose });

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
