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

function renderListOfItems(props = {}) {
  const onOpenCatalogPicker = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <ListOfItems
        loadingListItems={false}
        currentListName="Nákup"
        listItems={LIST_ITEMS}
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
        onOpenCatalogPicker={onOpenCatalogPicker}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onOpenCatalogPicker, container };
}

describe("ListOfItems catalog picker button", () => {
  it("renders the catalog picker button when the add-item button is visible", () => {
    renderListOfItems();
    expect(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    ).toBeInTheDocument();
  });

  it("stays visible while the add-item form is open, so the catalogue remains reachable while adding an item", () => {
    renderListOfItems({ isCreateListItemButtonHidden: true });
    expect(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    ).toBeInTheDocument();
  });

  it("hides when isCatalogPickerButtonHidden is set, e.g. while editing an existing item", () => {
    renderListOfItems({
      isCreateListItemButtonHidden: true,
      isCatalogPickerButtonHidden: true,
    });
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
