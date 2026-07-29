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
  render(
    <ThemeProvider theme={theme}>
      <ListOfItems
        loadingListItems={false}
        currentListName="Zoznam"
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
  return { onOpenCatalogPicker };
}

describe("ListOfItems catalog picker button", () => {
  it("renders the catalog picker button when the add-item button is visible", () => {
    renderListOfItems();
    expect(screen.getByAltText("Vybrať z katalógu")).toBeInTheDocument();
  });

  it("hides the catalog picker button when the add-item button is hidden", () => {
    renderListOfItems({ isCreateListItemButtonHidden: true });
    expect(screen.queryByAltText("Vybrať z katalógu")).not.toBeInTheDocument();
  });

  it("calls onOpenCatalogPicker when clicked", async () => {
    const { onOpenCatalogPicker } = renderListOfItems();

    await userEvent.click(screen.getByAltText("Vybrať z katalógu"));

    expect(onOpenCatalogPicker).toHaveBeenCalledTimes(1);
  });
});

describe("ListOfItems empty state", () => {
  it("renders the list name in bold within the translated empty message", () => {
    renderListOfItems({ listItems: {} });

    const bold = screen.getByText("Zoznam", { selector: "strong" });
    expect(bold).toBeInTheDocument();
    expect(screen.getByText(/je prázdny/)).toBeInTheDocument();
  });

  it("renders the translated add-item and catalog-picker buttons", () => {
    renderListOfItems({ listItems: {} });

    expect(
      screen.getByText("Pridať novú položku do zoznamu"),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Vybrať z katalógu")).toBeInTheDocument();
  });
});
