import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import ListOfItems from "./ListOfItems";

const LIST_ITEMS = {
  item1: { listItemText: "Mlieko", listItemDone: false },
};

function buildListOfItems(props = {}) {
  return (
    <ThemeProvider theme={theme}>
      <ListOfItems
        loadingListItems={false}
        currentListName="Nákup"
        listItems={LIST_ITEMS}
        categories={[]}
        currentUserId="test-uid"
        clicked={() => {}}
        markdone={() => {}}
        onDelete={() => {}}
        isDeleteModalVisible={false}
        listItemDeletingKey={null}
        confirmDelete={() => {}}
        cancelDelete={() => {}}
        isCreateListItemButtonHidden={false}
        onCreateButtonClick={() => {}}
        isListModalVisible={false}
        onOpenCatalogPicker={() => {}}
        onAddItemToCategory={() => {}}
        {...props}
      />
    </ThemeProvider>
  );
}

function renderListOfItems(props = {}) {
  const onOpenCatalogPicker = vi.fn();
  const { container, rerender } = render(
    buildListOfItems({ onOpenCatalogPicker, ...props }),
  );
  return { onOpenCatalogPicker, container, rerender };
}

describe("ListOfItems catalog picker button", () => {
  it("renders the catalog picker button when the add-item button is visible", () => {
    renderListOfItems();
    expect(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    ).toBeInTheDocument();
  });

  it("hides the catalog picker button when the add-item button is hidden, since the add-item dialog offers its own catalog picker button", () => {
    renderListOfItems({ isCreateListItemButtonHidden: true });
    expect(
      screen.queryByRole("button", { name: "Vybrať z katalógu" }),
    ).not.toBeInTheDocument();
  });

  it("calls onOpenCatalogPicker when clicked", async () => {
    const { onOpenCatalogPicker } = renderListOfItems();

    await userEvent.click(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    );

    expect(onOpenCatalogPicker).toHaveBeenCalledTimes(1);
  });
});

describe("ListOfItems ordering", () => {
  it("sorts items alphanumerically, case-insensitively, respecting Slovak accents", () => {
    const listItems = {
      item1: { listItemText: "Mlieko 10", listItemDone: false },
      item2: { listItemText: "mlieko 2", listItemDone: false },
      item3: { listItemText: "Vajcia", listItemDone: false },
      item4: { listItemText: "Chlieb", listItemDone: false },
      item5: { listItemText: "banán", listItemDone: false },
    };

    const { container } = renderListOfItems({ listItems });

    const expectedOrder = [
      "banán",
      "Chlieb",
      "mlieko 2",
      "Mlieko 10",
      "Vajcia",
    ];
    const positions = expectedOrder.map((text) =>
      container.textContent.indexOf(text),
    );

    positions.forEach((pos, i) => {
      expect(pos).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(pos).toBeGreaterThan(positions[i - 1]);
    });
  });
});

describe("ListOfItems empty state", () => {
  it("renders the list name in bold within the translated empty message", () => {
    renderListOfItems({ listItems: {} });

    const bold = screen.getByText("Nákup", { selector: "strong" });
    expect(bold).toBeInTheDocument();
    expect(screen.getByText(/je prázdny/)).toBeInTheDocument();
  });

  it("renders the translated add-item and catalog-picker buttons", () => {
    renderListOfItems({ listItems: {} });

    expect(
      screen.getByText("Pridať novú položku do zoznamu"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    ).toBeInTheDocument();
  });
});

describe("ListOfItems category grouping", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("renders a heading per category, in alphabetical order", () => {
    const listItems = {
      item1: {
        listItemText: "Chlieb",
        listItemDone: false,
        categoryId: "cat-2",
      },
      item2: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
  });

  it("buckets an item with no categoryId under the translated uncategorized heading", () => {
    const listItems = { item1: { listItemText: "Banán", listItemDone: false } };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Nezaradené (1)")).toBeInTheDocument();
  });
});

describe("ListOfItems add-item-to-category button", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
  ];

  it("renders an add-item button on an active category heading", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    ).toBeInTheDocument();
  });

  it("renders an add-item button on the Nezaradené active heading", () => {
    const listItems = { item1: { listItemText: "Banán", listItemDone: false } };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Nezaradené",
      }),
    ).toBeInTheDocument();
  });

  it("does not render an add-item button on a done-section category heading", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(
      screen.queryByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    ).not.toBeInTheDocument();
  });

  it("calls onAddItemToCategory with the category's id and name when clicked", async () => {
    const onAddItemToCategory = vi.fn();
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({
      listItems,
      categories: CATEGORIES,
      onAddItemToCategory,
    });

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );

    expect(onAddItemToCategory).toHaveBeenCalledWith("cat-1", "Mliečne");
  });

  it("calls onAddItemToCategory with undefined categoryId for Nezaradené", async () => {
    const onAddItemToCategory = vi.fn();
    const listItems = { item1: { listItemText: "Banán", listItemDone: false } };

    renderListOfItems({
      listItems,
      categories: CATEGORIES,
      onAddItemToCategory,
    });

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Nezaradené",
      }),
    );

    expect(onAddItemToCategory).toHaveBeenCalledWith(undefined, "Nezaradené");
  });
});

describe("ListOfItems category collapse", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("hides a category's items when its heading is clicked, and shows them again on a second click", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Mliečne (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Mliečne (1)"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("collapses categories independently, not as an accordion", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Chlieb",
        listItemDone: false,
        categoryId: "cat-2",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(screen.getByText("Mliečne (1)"));

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("keeps the active and DONE sections' collapse state independent for the same category name", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Jogurt",
        listItemDone: true,
        categoryId: "cat-1",
      },
      item3: {
        listItemText: "Smotana",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(screen.getByText("Mliečne (1)"));

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.getByText("Smotana")).toBeInTheDocument();
  });
});

describe("ListOfItems active section banner", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("renders the Aktívne banner with the active item count", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Chlieb",
        listItemDone: false,
        categoryId: "cat-2",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Aktívne (2)")).toBeInTheDocument();
  });

  it("hides the Aktívne banner when there are no active items", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.queryByText(/^Aktívne/)).not.toBeInTheDocument();
  });

  it("hides the whole active section, including category headings, when the Aktívne banner is clicked, and restores it on a second click", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Mliečne (1)")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (1)"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
  });
});

describe("ListOfItems collapse-all / expand-all controls", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  const twoActiveCategoryItems = () => ({
    item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    item2: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
  });

  it("bulk-collapses every active category's items while keeping their headings visible, and expands them again on a second click", async () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Aktívne – rozbaliť všetky kategórie",
      }),
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("hides the bulk-collapse icon when its section is hidden, and restores it when the section is shown again", async () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    expect(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (2)"));
    expect(
      screen.queryByRole("button", {
        name: "Aktívne – zbaliť všetky kategórie",
      }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (2)"));
    expect(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    ).toBeInTheDocument();
  });

  it("keeps a section's bulk-collapse state across a hide/show cycle of that section", async () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (2)"));
    expect(screen.queryByText("Mliečne (1)")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (2)"));

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Aktívne – rozbaliť všetky kategórie",
      }),
    ).toBeInTheDocument();
  });

  it("rotates the bulk-collapse icon to reflect whether the next click will collapse or expand", async () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    const collapseAllButton = screen.getByRole("button", {
      name: "Aktívne – zbaliť všetky kategórie",
    });
    expect(collapseAllButton.querySelector("svg")).toHaveStyle({
      transform: "rotate(90deg)",
    });

    await userEvent.click(collapseAllButton);

    const expandAllButton = screen.getByRole("button", {
      name: "Aktívne – rozbaliť všetky kategórie",
    });
    expect(expandAllButton.querySelector("svg")).toHaveStyle({
      transform: "rotate(0deg)",
    });
  });

  it("colors the active section's bulk-collapse icon with the ink accent, matching the Aktívne banner", () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    const collapseAllButton = screen.getByRole("button", {
      name: "Aktívne – zbaliť všetky kategórie",
    });
    expect(collapseAllButton).toHaveStyle({ color: theme.colors.ink });
  });

  it("bulk-collapses every done category's items while keeping their headings visible, and expands them again on a second click", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Chlieb",
        listItemDone: true,
        categoryId: "cat-2",
      },
    };
    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Hotové – zbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Hotové – rozbaliť všetky kategórie",
      }),
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("colors the done section's bulk-collapse icon with the fresh accent, matching the Hotové banner", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Chlieb",
        listItemDone: true,
        categoryId: "cat-2",
      },
    };
    renderListOfItems({ listItems, categories: CATEGORIES });

    const collapseAllButton = screen.getByRole("button", {
      name: "Hotové – zbaliť všetky kategórie",
    });
    expect(collapseAllButton).toHaveStyle({ color: theme.colors.fresh });
  });

  it("collapses all categories when they're in a mixed open/closed state, rather than toggling each individually", async () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    await userEvent.click(screen.getByText("Mliečne (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("lets one category be individually re-expanded after a bulk collapse, without disturbing the other collapsed category", async () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Mliečne (1)"));

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("keeps the active and done sections' collapse-all controls independent", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Jogurt",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };
    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hotové – zbaliť všetky kategórie" }),
    ).toBeInTheDocument();
  });

  it("does not hide category headings when bulk-collapsing, unlike the section banner's own hide-whole-section toggle", async () => {
    renderListOfItems({
      listItems: twoActiveCategoryItems(),
      categories: CATEGORIES,
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
  });
});

describe("ListOfItems done section", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("renders no DONE banner when nothing is done", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.queryByText("Hotové")).not.toBeInTheDocument();
  });

  it("moves a done item below the DONE banner, after the active items", () => {
    const listItems = {
      item1: {
        listItemText: "Chlieb",
        listItemDone: false,
        categoryId: "cat-2",
      },
      item2: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    const { container } = renderListOfItems({
      listItems,
      categories: CATEGORIES,
    });

    const positions = ["Pekáreň", "Hotové", "Mliečne"].map((text) =>
      container.textContent.indexOf(text),
    );

    positions.forEach((pos) => expect(pos).toBeGreaterThanOrEqual(0));
    expect(positions[0]).toBeLessThan(positions[1]);
    expect(positions[1]).toBeLessThan(positions[2]);
  });

  it("groups done items by category, sorted alphabetically among themselves", () => {
    const listItems = {
      item1: {
        listItemText: "Chlieb",
        listItemDone: true,
        categoryId: "cat-2",
      },
      item2: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    const { container } = renderListOfItems({
      listItems,
      categories: CATEGORIES,
    });

    const positions = ["Hotové", "Mliečne", "Pekáreň"].map((text) =>
      container.textContent.indexOf(text),
    );

    positions.forEach((pos, i) => {
      expect(pos).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(pos).toBeGreaterThan(positions[i - 1]);
    });
  });

  it("buckets a done item with no categoryId under the uncategorized heading, within the DONE section", () => {
    const listItems = {
      item1: { listItemText: "Banán", listItemDone: true },
    };

    const { container } = renderListOfItems({
      listItems,
      categories: CATEGORIES,
    });

    const positions = ["Hotové", "Nezaradené"].map((text) =>
      container.textContent.indexOf(text),
    );
    expect(positions[0]).toBeGreaterThanOrEqual(0);
    expect(positions[1]).toBeGreaterThan(positions[0]);
  });

  it("shows the total done-item count in the DONE banner", () => {
    const listItems = {
      item1: {
        listItemText: "Chlieb",
        listItemDone: true,
        categoryId: "cat-2",
      },
      item2: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Hotové (2)")).toBeInTheDocument();
  });

  it("hides every done category and its items when the DONE banner is clicked, and restores them on a second click", async () => {
    const listItems = {
      item1: {
        listItemText: "Chlieb",
        listItemDone: false,
        categoryId: "cat-2",
      },
      item2: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Hotové (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Mliečne (1)")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Hotové (1)"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });
});

describe("ListOfItems clear-done button", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
  ];

  it("renders the clear-done button when at least one done item is deletable by the current user", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        createdBy: "owner-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "owner-uid",
      isListOwner: true,
    });

    expect(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    ).toBeInTheDocument();
  });

  it("hides the clear-done button when the done section has no items deletable by the current user", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        createdBy: "someone-else-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "member-uid",
      isListOwner: false,
    });

    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("hides the clear-done button when there are no done items at all", () => {
    const listItems = {
      item1: { listItemText: "Chlieb", listItemDone: false },
    };

    renderListOfItems({
      listItems,
      currentUserId: "owner-uid",
      isListOwner: true,
    });

    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("hides the clear-done button when the done section is collapsed", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        createdBy: "owner-uid",
        categoryId: "cat-1",
      },
    };

    renderListOfItems({
      listItems,
      categories: CATEGORIES,
      currentUserId: "owner-uid",
      isListOwner: true,
    });

    await userEvent.click(screen.getByText("Hotové (1)"));

    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("calls onClearDone with exactly the deletable subset, not the full done set, when a non-owner has done items created by others", async () => {
    const onClearDone = vi.fn();
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        createdBy: "member-uid",
      },
      item2: {
        listItemText: "Chlieb",
        listItemDone: true,
        createdBy: "someone-else-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "member-uid",
      isListOwner: false,
      onClearDone,
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    );

    expect(onClearDone).toHaveBeenCalledWith(["item1"]);
  });
});

describe("ListOfItems item ownership gating", () => {
  it("hides the delete button for an item the current user did not create, when they are not the list owner", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        createdBy: "owner-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "member-uid",
      isListOwner: false,
    });

    expect(
      screen.queryByRole("button", { name: "delete list item" }),
    ).not.toBeInTheDocument();
  });

  it("shows the delete button for an item the current user created themselves, even as a non-owner", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        createdBy: "member-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "member-uid",
      isListOwner: false,
    });

    expect(
      screen.getByRole("button", { name: "delete list item" }),
    ).toBeInTheDocument();
  });

  it("shows the delete button for any item when the current user is the list owner", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        createdBy: "someone-else-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "owner-uid",
      isListOwner: true,
    });

    expect(
      screen.getByRole("button", { name: "delete list item" }),
    ).toBeInTheDocument();
  });
});

describe("ListOfItems unread notes badge", () => {
  it("shows the badge on an item whose lastNoteAt is newer than the current user's notesViewedBy stamp", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        lastNoteAt: 200,
        notesViewedBy: { "member-uid": 100 },
      },
    };

    const { container } = renderListOfItems({
      listItems,
      currentUserId: "member-uid",
    });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="unread-dot"]'),
    ).toBeInTheDocument();
    expect(container).toBeInTheDocument();
  });

  it("hides the badge on an item the current user has already viewed", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        lastNoteAt: 100,
        notesViewedBy: { "member-uid": 200 },
      },
    };

    renderListOfItems({ listItems, currentUserId: "member-uid" });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="unread-dot"]'),
    ).toBeNull();
  });

  it("hides the badge on an item that has never had a note", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false },
    };

    renderListOfItems({ listItems, currentUserId: "member-uid" });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="unread-dot"]'),
    ).toBeNull();
  });
});

describe("ListOfItems notesDisabled computation", () => {
  it("shows no strike-through when the list and item both have notes enabled", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false },
    };
    const { container } = renderListOfItems({
      listItems,
      listNotesEnabled: true,
    });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeNull();
    expect(container).toBeInTheDocument();
  });

  it("marks every item's icon disabled, with the list-wide tooltip, when the list disables notes", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false },
      item2: {
        listItemText: "Chlieb",
        listItemDone: false,
        notesEnabled: true,
      },
    };
    renderListOfItems({ listItems, listNotesEnabled: false });

    const buttons = screen.getAllByRole("button", {
      name: "poznámky vypnuté vlastníkom zoznamu",
    });
    expect(buttons).toHaveLength(2);
    buttons.forEach((button) => {
      expect(
        button.querySelector('[data-testid="notes-disabled-strike"]'),
      ).toBeInTheDocument();
    });
  });

  it("marks only the flagged item disabled, with the item-level tooltip, when just that item disables notes", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        notesEnabled: false,
      },
      item2: { listItemText: "Chlieb", listItemDone: false },
    };
    renderListOfItems({ listItems, listNotesEnabled: true });

    expect(
      screen.getByRole("button", {
        name: "poznámky vypnuté pre túto položku vlastníkom zoznamu",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "diskusia k položke" }),
    ).toBeInTheDocument();
  });
});

describe("ListOfItems search", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];
  const LIST_ITEMS_MIXED = {
    item1: {
      listItemText: "Mlieko",
      listItemDone: false,
      categoryId: "cat-1",
    },
    item2: {
      listItemText: "Chlieb",
      listItemDone: false,
      categoryId: "cat-2",
    },
    item3: { listItemText: "Jogurt", listItemDone: true, categoryId: "cat-1" },
  };

  it("filters both Active and Done groups to items whose text matches the query", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "jog",
    });

    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("does not surface items purely because the owning category's name matches", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "mliec",
    });

    expect(
      screen.getByText("Žiadne položky nezodpovedajú hľadaniu"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Jogurt")).not.toBeInTheDocument();
  });

  it("matches when the query only appears mid-word, not at the start of the item text", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "iek",
    });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
    expect(screen.queryByText("Jogurt")).not.toBeInTheDocument();
  });

  it("auto-expands a category the user had collapsed, and restores the collapse once the search is cleared", async () => {
    const { rerender } = renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
    });

    await userEvent.click(screen.getByText("Pekáreň (1)"));
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    rerender(
      buildListOfItems({
        listItems: LIST_ITEMS_MIXED,
        categories: CATEGORIES,
        searchQuery: "chlieb",
      }),
    );
    expect(screen.getByText("Chlieb")).toBeInTheDocument();

    rerender(
      buildListOfItems({
        listItems: LIST_ITEMS_MIXED,
        categories: CATEGORIES,
        searchQuery: "",
      }),
    );
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("shows a no-results message when nothing matches", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "neexistuje",
    });

    expect(
      screen.getByText("Žiadne položky nezodpovedajú hľadaniu"),
    ).toBeInTheDocument();
  });

  it("hides the collapse-all and clear-done icons while searching", () => {
    const doneItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Jogurt",
        listItemDone: true,
        categoryId: "cat-1",
        createdBy: "test-uid",
      },
    };
    renderListOfItems({
      listItems: doneItems,
      categories: CATEGORIES,
      currentUserId: "test-uid",
      isListOwner: true,
      searchQuery: "jog",
    });

    expect(
      screen.queryByRole("button", {
        name: /zbaliť všetky kategórie|rozbaliť všetky kategórie/,
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("shows the filtered count, not the section total, in the section heading while searching", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "jog",
    });

    expect(screen.getByText("Hotové (1)")).toBeInTheDocument();
    expect(screen.queryByText(/^Aktívne/)).not.toBeInTheDocument();
  });

  it("ignores clicks on category/section toggles while searching, so they don't silently collapse once the search clears", async () => {
    const { rerender } = renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "mli",
    });

    // Only "Mlieko" begins with "mli", so only the Active section's
    // "Mliečne (1)" category toggle renders. Clicking it (visually
    // expanded, forced-open while searching) must not register as a real
    // collapse.
    await userEvent.click(screen.getByText("Mliečne (1)"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    rerender(
      buildListOfItems({
        listItems: LIST_ITEMS_MIXED,
        categories: CATEGORIES,
        searchQuery: "",
      }),
    );
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });
});
