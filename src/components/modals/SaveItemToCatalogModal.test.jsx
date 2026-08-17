import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import SaveItemToCatalogModal from "./SaveItemToCatalogModal";

function renderModal(props = {}) {
  const onSave = vi.fn();
  const onSkip = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SaveItemToCatalogModal
        visible
        itemText="Mlieko"
        categories={["Mliečne", "Pekáreň"]}
        onSave={onSave}
        onSkip={onSkip}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onSave, onSkip };
}

describe("SaveItemToCatalogModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("renders the item text and both footer buttons", () => {
    renderModal();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Preskočiť")).toBeInTheDocument();
    expect(screen.getByText("Uložiť")).toBeInTheDocument();
  });

  it("calls onSkip when Preskočiť is clicked", async () => {
    const { onSkip } = renderModal();
    await userEvent.click(screen.getByText("Preskočiť"));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("calls onSave with the category name when Uložiť is clicked", async () => {
    const { onSave } = renderModal({ categoryName: "Mliečne" });
    await userEvent.click(screen.getByText("Uložiť"));
    expect(onSave).toHaveBeenCalledWith("Mliečne");
  });

  it("calls onSkip when the new X button is clicked", async () => {
    const { onSkip } = renderModal();
    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
