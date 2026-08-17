import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import "../../i18n";
import AssignItemCategoryModal from "./AssignItemCategoryModal";

function renderModal(props = {}) {
  const onConfirm = vi.fn().mockResolvedValue(true);
  const onSkip = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <AssignItemCategoryModal
        visible
        itemText="Mlieko"
        alsoSaveToCatalog
        categories={["Mliečne", "Pekáreň"]}
        catalogError={null}
        onConfirm={onConfirm}
        onSkip={onSkip}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onConfirm, onSkip };
}

describe("AssignItemCategoryModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("renders the given item text", () => {
    renderModal();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("confirms immediately when an existing category chip is picked", async () => {
    const onClose = vi.fn();
    const { onConfirm } = renderModal({ onClose });

    await userEvent.click(screen.getByText("Mliečne"));

    expect(onConfirm).toHaveBeenCalledWith("Mlieko", "Mliečne");
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onConfirm with a newly typed category", async () => {
    const { onConfirm } = renderModal();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onConfirm).toHaveBeenCalledWith("Mlieko", "Ovocie");
  });

  it("closes without calling onConfirm when Skip is clicked", async () => {
    const { onConfirm, onSkip } = renderModal();

    await userEvent.click(screen.getByText("Preskočiť"));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("shows catalogError inline when present", () => {
    renderModal({ catalogError: "network down" });
    expect(screen.getByText(/network down/)).toBeInTheDocument();
  });

  it("shows an error and does not call onConfirm for a too-short category", async () => {
    const { onConfirm } = renderModal();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("renders the item text in bold within the translated assignment prompt", () => {
    renderModal();
    expect(
      screen.getByText("Mlieko", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/do kategórie:/)).toBeInTheDocument();
  });

  it("shows the category assignment form when alsoSaveToCatalog is true", () => {
    renderModal({ alsoSaveToCatalog: true });
    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("shows the assign-only prompt when alsoSaveToCatalog is false", () => {
    renderModal({ alsoSaveToCatalog: false });
    expect(screen.getByText(/do kategórie:/)).toBeInTheDocument();
  });

  it("shows the assignment title when alsoSaveToCatalog is true", () => {
    renderModal({ alsoSaveToCatalog: true });
    expect(screen.getByText("Priradiť do kategórie")).toBeInTheDocument();
  });

  it("shows the assign-only title when alsoSaveToCatalog is false", () => {
    renderModal({ alsoSaveToCatalog: false });
    expect(screen.getByText("Priradiť do kategórie")).toBeInTheDocument();
  });

  it("re-enables the Save button after onConfirm rejects", async () => {
    // handleConfirm intentionally lets a throwing onConfirm keep propagating
    // (belt-and-suspenders for future consumers) after clearing submitting
    // state in a finally block, so the rejection here is expected to surface
    // as an unhandled rejection rather than something the component catches.
    const originalListeners = process.listeners("unhandledRejection");
    process.removeAllListeners("unhandledRejection");
    process.on("unhandledRejection", () => {});

    try {
      const onConfirm = vi.fn().mockRejectedValue(new Error("boom"));
      const onSkip = vi.fn();
      render(
        <ThemeProvider theme={theme}>
          <AssignItemCategoryModal
            visible
            itemText="Mlieko"
            alsoSaveToCatalog
            categories={["Mliečne", "Pekáreň"]}
            catalogError={null}
            onConfirm={onConfirm}
            onSkip={onSkip}
          />
        </ThemeProvider>,
      );

      await userEvent.click(screen.getByText("Mliečne"));
      await userEvent.click(screen.getByText("Uložiť"));

      expect(screen.getByText("Uložiť")).not.toBeDisabled();
    } finally {
      process.removeAllListeners("unhandledRejection");
      originalListeners.forEach((listener) =>
        process.on("unhandledRejection", listener),
      );
    }
  });

  it("calls onSkip when the new X button is clicked", async () => {
    const onSkip = vi.fn();
    renderModal({ onSkip });

    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
