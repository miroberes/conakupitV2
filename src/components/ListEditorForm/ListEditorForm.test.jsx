import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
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

describe("ListEditorForm multiline behavior", () => {
  it("shows the multiline hint when creating a new item", () => {
    renderForm({ listItemText: "" });
    expect(
      screen.getByText("Viac riadkov = viac položiek"),
    ).toBeInTheDocument();
  });

  it("hides the multiline hint while updating an existing item", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko" },
    });
    expect(
      screen.queryByText("Viac riadkov = viac položiek"),
    ).not.toBeInTheDocument();
  });

  it("hides the multiline hint when read-only", () => {
    renderForm({ readOnly: true });
    expect(
      screen.queryByText("Viac riadkov = viac položiek"),
    ).not.toBeInTheDocument();
  });

  it("hides catalog-suggestion chips once the textarea has 2+ non-empty lines", () => {
    renderForm({ listItemText: "Mlieko\nChlieb" });
    expect(screen.queryByText("Mlieko kondenzované")).not.toBeInTheDocument();
  });

  it("still shows catalog-suggestion chips for a single-line value", () => {
    renderForm({ listItemText: "Mli" });
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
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

describe("ListEditorForm move-category button", () => {
  it("renders the move-category button when onOpenMoveCategory is provided", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveCategory: () => {},
    });
    expect(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    ).toBeInTheDocument();
  });

  it("does not render the move-category button when onOpenMoveCategory is not provided", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
    });
    expect(
      screen.queryByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    ).not.toBeInTheDocument();
  });

  it("calls onOpenMoveCategory when clicked", async () => {
    const onOpenMoveCategory = vi.fn();
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveCategory,
    });

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );

    expect(onOpenMoveCategory).toHaveBeenCalledTimes(1);
  });

  it("shows the current category chip next to the move button", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveCategory: () => {},
      currentCategory: "Mliečne",
    });

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("falls back to the uncategorized label when there is no current category", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveCategory: () => {},
      currentCategory: undefined,
    });

    expect(screen.getByText("Nezaradené")).toBeInTheDocument();
  });

  it("does not render the chip when onOpenMoveCategory is not provided", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      currentCategory: "Mliečne",
    });

    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
  });
});

describe("ListEditorForm move-to-list button", () => {
  it("renders the move-to-list button when onOpenMoveToList is provided", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveToList: () => {},
    });
    expect(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    ).toBeInTheDocument();
  });

  it("does not render the move-to-list button when onOpenMoveToList is not provided", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
    });
    expect(
      screen.queryByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    ).not.toBeInTheDocument();
  });

  it("calls onOpenMoveToList when clicked", async () => {
    const onOpenMoveToList = vi.fn();
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveToList,
    });

    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );

    expect(onOpenMoveToList).toHaveBeenCalledTimes(1);
  });
});

describe("ListEditorForm catalog checkbox", () => {
  it("renders the checkbox with its label when catalogCheckbox is provided", () => {
    renderForm({ catalogCheckbox: { checked: false, onChange: () => {} } });
    expect(
      screen.getByRole("checkbox", {
        name: "Neukladať položku aj do katalógu",
      }),
    ).toBeInTheDocument();
  });

  it("does not render the checkbox when catalogCheckbox is null", () => {
    renderForm({ catalogCheckbox: null });
    expect(
      screen.queryByRole("checkbox", {
        name: "Neukladať položku aj do katalógu",
      }),
    ).not.toBeInTheDocument();
  });

  it("reflects the checked state and calls onChange when clicked", async () => {
    const onChange = vi.fn();
    renderForm({ catalogCheckbox: { checked: true, onChange } });

    const checkbox = screen.getByRole("checkbox", {
      name: "Neukladať položku aj do katalógu",
    });
    expect(checkbox).toHaveAttribute("aria-checked", "true");

    await userEvent.click(checkbox);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("ListEditorForm catalog category field", () => {
  it("renders the category field with its placeholder when catalogCategoryField is provided", () => {
    renderForm({
      catalogCategoryField: { value: "", onChange: () => {}, categories: [] },
    });
    expect(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
    ).toBeInTheDocument();
  });

  it("does not render the category field when catalogCategoryField is null", () => {
    renderForm({ catalogCategoryField: null });
    expect(
      screen.queryByPlaceholderText("Kategória pre katalóg (voliteľné)"),
    ).not.toBeInTheDocument();
  });

  it("shows category suggestion chips and calls onChange when one is tapped", async () => {
    const onChange = vi.fn();
    renderForm({
      catalogCategoryField: {
        value: "",
        onChange,
        categories: ["Ovocie", "Mliečne"],
      },
    });

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Ovocie"));
    expect(onChange).toHaveBeenCalledWith("Ovocie");
  });
});

describe("ListEditorForm textarea font size", () => {
  // jsdom doesn't correctly resolve `font: inherit;` followed by a later
  // `font-size: <rem>` override (it resolves to the inherited value
  // regardless of the rem override), so getComputedStyle/toHaveStyle can't
  // verify this — assert on the source text instead, same as
  // Layout.test.jsx does for its own confirmed jsdom CSS limitation.
  it("declares a 16px font-size so mobile Safari doesn't auto-zoom the page on focus", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(
      join(__dirname, "./ListEditorForm.jsx"),
      "utf-8",
    );

    const textareaBlock = source.match(
      /const ListEditorFormTextarea = styled\.textarea`[^`]*`/,
    )[0];
    expect(textareaBlock).toMatch(/font-size:\s*1rem/);
  });
});

describe("ListEditorForm textarea sizing", () => {
  // Same jsdom limitation as the font-size block above - assert on source.
  it("is taller than the old default and resizable vertically", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(
      join(__dirname, "./ListEditorForm.jsx"),
      "utf-8",
    );

    const textareaBlock = source.match(
      /const ListEditorFormTextarea = styled\.textarea`[^`]*`/,
    )[0];
    expect(textareaBlock).toMatch(/min-height:\s*110px/);
    expect(textareaBlock).toMatch(/resize:\s*vertical/);
  });
});

describe("ListEditorForm submit button disabled state", () => {
  it("is enabled by default", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Pridať" })).toBeEnabled();
  });

  it("is disabled when isSubmitDisabled is true", () => {
    renderForm({ isSubmitDisabled: true });
    expect(screen.getByRole("button", { name: "Pridať" })).toBeDisabled();
  });
});

describe("ListEditorForm read-only mode", () => {
  it("leaves the textarea editable by default", () => {
    renderForm();
    expect(screen.getByRole("textbox")).not.toHaveAttribute("readonly");
  });

  it("marks the textarea read-only when readOnly is true", () => {
    renderForm({ readOnly: true });
    expect(screen.getByRole("textbox")).toHaveAttribute("readonly");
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
