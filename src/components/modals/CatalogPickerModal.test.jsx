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
        onManage={() => {}}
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

  it("renders category headings but starts with items collapsed", () => {
    renderModal();

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Jogurt")).not.toBeInTheDocument();
  });

  it("expands a category on click to reveal its items", async () => {
    renderModal();

    await userEvent.click(screen.getByText("Mliečne"));

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("calls onPick with the tapped item's text", async () => {
    const onPick = renderModal();

    await userEvent.click(screen.getByText("Mliečne"));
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

  it("calls onManage when the manage link is clicked", async () => {
    const onManage = vi.fn();
    renderModal(vi.fn(), { onManage });

    await userEvent.click(screen.getByText("Spravovať katalóg"));

    expect(onManage).toHaveBeenCalledTimes(1);
  });
});
