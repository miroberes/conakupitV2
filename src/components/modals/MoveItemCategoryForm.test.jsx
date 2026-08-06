import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import MoveItemCategoryForm from "./MoveItemCategoryForm";

function renderForm(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <MoveItemCategoryForm
        visible
        itemText="Mlieko"
        categories={["Mliečne"]}
        onSave={vi.fn().mockResolvedValue(true)}
        onCancel={vi.fn()}
        {...props}
      />
    </ThemeProvider>,
  );
}

describe("MoveItemCategoryForm", () => {
  it("renders nothing when not visible", () => {
    renderForm({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("renders as a dialog on its own, separate from any parent modal", () => {
    renderForm();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("renders the move title", () => {
    renderForm();
    expect(screen.getByText("Presunúť do kategórie")).toBeInTheDocument();
  });

  it("shows the item's own name in the prompt", () => {
    renderForm();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("excludes the item's current category from the suggestion chips", () => {
    renderForm({
      categories: ["Mliečne", "Zelenina"],
      currentCategory: "Mliečne",
    });

    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
    expect(screen.getByText("Zelenina")).toBeInTheDocument();
  });

  it("calls onSave with the trimmed typed category name", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    renderForm({ onSave });

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "  Ovocie  ");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onSave).toHaveBeenCalledWith("Ovocie");
  });

  it("shows an error and does not call onSave for a too-short category name", async () => {
    const onSave = vi.fn();
    renderForm({ onSave });

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("calls onCancel when the cancel button is clicked", async () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });

    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
