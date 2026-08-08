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
  it("renders as a labeled group, not a separate dialog", () => {
    renderForm();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Presunúť do kategórie" }),
    ).toBeInTheDocument();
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

    expect(
      screen.queryByRole("button", { name: "Mliečne" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Zelenina")).toBeInTheDocument();
  });

  it("does not show the item's current category below the prompt", () => {
    renderForm({
      categories: ["Mliečne", "Zelenina"],
      currentCategory: "Mliečne",
    });

    expect(screen.queryByText("Z kategórie:")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Mliečne", { selector: "span" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nezaradené", { selector: "span" }),
    ).not.toBeInTheDocument();
  });

  it("saves and closes the reassignment section when a category chip is selected", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onCancel = vi.fn();
    renderForm({
      categories: ["Mliečne", "Zelenina"],
      currentCategory: "Mliečne",
      onSave,
      onCancel,
    });

    await userEvent.click(screen.getByText("Zelenina"));

    expect(onSave).toHaveBeenCalledWith("Zelenina");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("calls onSave with the trimmed typed category name", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    renderForm({ onSave });

    await userEvent.type(
      screen.getByPlaceholderText("Kategória"),
      "  Ovocie  ",
    );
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

  it("shows a prefixed catalogError message when set", () => {
    renderForm({ catalogError: 'Názov "Nezaradené" je vyhradený systémom' });

    expect(
      screen.getByText('Chyba: Názov "Nezaradené" je vyhradený systémom'),
    ).toBeInTheDocument();
  });

  it("prefers catalogError over the local too-short error when both could apply", async () => {
    const onSave = vi.fn();
    renderForm({
      onSave,
      catalogError: 'Názov "Nezaradené" je vyhradený systémom',
    });

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText('Chyba: Názov "Nezaradené" je vyhradený systémom'),
    ).toBeInTheDocument();
  });

  it("calls onCancel when the cancel button is clicked", async () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });

    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
