import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CatalogPickerModal from "./CatalogPickerModal";

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", category: "Mliečne" },
  { id: "2", text: "Chlieb", category: "Pekáreň" },
  { id: "3", text: "Jogurt", category: "Mliečne" },
];

function renderModal(onPick = vi.fn(), props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <CatalogPickerModal
        visible
        catalogItems={CATALOG_ITEMS}
        onPick={onPick}
        onClose={() => {}}
        {...props}
      />
    </ThemeProvider>,
  );
  return onPick;
}

describe("CatalogPickerModal", () => {
  it("renders nothing when not visible", () => {
    renderModal(vi.fn(), { visible: false });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
  });

  it("groups items under their category headings", () => {
    renderModal();

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("calls onPick with the tapped item's text", async () => {
    const onPick = renderModal();

    await userEvent.click(screen.getByText("Jogurt"));

    expect(onPick).toHaveBeenCalledWith("Jogurt");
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
});
