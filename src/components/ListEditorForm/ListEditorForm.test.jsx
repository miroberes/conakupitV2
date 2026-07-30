import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import ListEditorForm, { filterCatalogItems } from "./ListEditorForm";

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", category: "Mliečne" },
  { id: "2", text: "Mlieko kondenzované", category: "Mliečne" },
  { id: "3", text: "Chlieb", category: "Pekáreň" },
];

describe("filterCatalogItems", () => {
  it("returns items whose text contains the substring, case-insensitively", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "MLI")).toEqual([
      CATALOG_ITEMS[0],
      CATALOG_ITEMS[1],
    ]);
  });

  it("returns an empty array for an empty input", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "")).toEqual([]);
  });

  it("returns an empty array for a whitespace-only input", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "   ")).toEqual([]);
  });

  it("returns an empty array when nothing matches", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "xyz")).toEqual([]);
  });
});

function renderForm(props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <ListEditorForm
        listItemText=""
        listItemUpdating={null}
        updating={false}
        onSubmit={() => {}}
        onChange={() => {}}
        submitButtonCaption="Pridať"
        onCancel={() => {}}
        catalogItems={CATALOG_ITEMS}
        onPickCatalogItem={() => {}}
        {...props}
      />
    </ThemeProvider>,
  );
}

describe("ListEditorForm autocomplete", () => {
  it("shows no suggestions when the input is empty", () => {
    renderForm({ listItemText: "" });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows matching suggestions once text is typed", () => {
    renderForm({ listItemText: "mli" });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Mlieko kondenzované")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("calls onPickCatalogItem with the tapped suggestion's text", async () => {
    const onPickCatalogItem = vi.fn();
    renderForm({ listItemText: "mli", onPickCatalogItem });

    await userEvent.click(screen.getByText("Mlieko kondenzované"));

    expect(onPickCatalogItem).toHaveBeenCalledWith("Mlieko kondenzované");
  });

  it("hides suggestions while updating an existing item", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "mli", id: "x" },
    });

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });
});

describe("ListEditorForm catalog picker button", () => {
  it("renders the catalog picker button when onOpenCatalogPicker is provided", () => {
    renderForm({ onOpenCatalogPicker: () => {} });
    expect(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    ).toBeInTheDocument();
  });

  it("does not render the catalog picker button when onOpenCatalogPicker is not provided", () => {
    renderForm();
    expect(
      screen.queryByRole("button", { name: "Vybrať z katalógu" }),
    ).not.toBeInTheDocument();
  });

  it("calls onOpenCatalogPicker when clicked", async () => {
    const onOpenCatalogPicker = vi.fn();
    renderForm({ onOpenCatalogPicker });

    await userEvent.click(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    );

    expect(onOpenCatalogPicker).toHaveBeenCalledTimes(1);
  });
});

describe("ListEditorForm errorMessage", () => {
  it("renders nothing when errorMessage is not set", () => {
    renderForm();
    expect(screen.queryByText(/Chyba/)).not.toBeInTheDocument();
  });

  it("renders the errorMessage inline when set", () => {
    renderForm({ errorMessage: "Položka zoznamu neobsahuje žiadny text" });
    expect(
      screen.getByText(/Položka zoznamu neobsahuje žiadny text/),
    ).toBeInTheDocument();
  });

  it("renders the translated cancel button", () => {
    renderForm();
    expect(screen.getByText("Zrušiť")).toBeInTheDocument();
  });
});
