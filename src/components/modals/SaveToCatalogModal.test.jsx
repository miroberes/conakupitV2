import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import "../../i18n";
import SaveToCatalogModal from "./SaveToCatalogModal";

function renderModal(props = {}) {
  const onSave = vi.fn().mockResolvedValue(true);
  const onSkip = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SaveToCatalogModal
        visible
        itemText="Mlieko"
        categories={["Mliečne", "Pekáreň"]}
        catalogError={null}
        onSave={onSave}
        onSkip={onSkip}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onSave, onSkip };
}

describe("SaveToCatalogModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("renders the given item text", () => {
    renderModal();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("calls onSave with the picked existing category", async () => {
    const { onSave } = renderModal();

    await userEvent.click(screen.getByText("Mliečne"));
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onSave).toHaveBeenCalledWith("Mlieko", "Mliečne");
  });

  it("calls onSave with a newly typed category", async () => {
    const { onSave } = renderModal();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onSave).toHaveBeenCalledWith("Mlieko", "Ovocie");
  });

  it("closes without calling onSave when Skip is clicked", async () => {
    const { onSave, onSkip } = renderModal();

    await userEvent.click(screen.getByText("Preskočiť"));

    expect(onSave).not.toHaveBeenCalled();
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("shows catalogError inline when present", () => {
    renderModal({ catalogError: "network down" });
    expect(screen.getByText(/network down/)).toBeInTheDocument();
  });

  it("shows an error and does not call onSave for a too-short category", async () => {
    const { onSave } = renderModal();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("renders the item text in bold within the translated save prompt", () => {
    renderModal();
    expect(
      screen.getByText("Mlieko", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/do katalógu\?/)).toBeInTheDocument();
  });
});
