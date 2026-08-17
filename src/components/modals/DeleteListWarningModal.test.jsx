import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import DeleteListWarningModal from "./DeleteListWarningModal";

function renderModal(props) {
  return render(
    <ThemeProvider theme={theme}>
      <DeleteListWarningModal {...props} />
    </ThemeProvider>,
  );
}

const baseProps = {
  visible: true,
  listName: "Nákup",
  itemCount: 5,
  doneCount: 2,
  undoneCount: 3,
  cancel: () => {},
  onContinue: () => {},
};

describe("DeleteListWarningModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ ...baseProps, visible: false });
    expect(
      screen.queryByText("Zoznam obsahuje položky"),
    ).not.toBeInTheDocument();
  });

  it("renders the title and the item-count breakdown", () => {
    renderModal(baseProps);

    expect(screen.getByText("Zoznam obsahuje položky")).toBeInTheDocument();
    expect(screen.getByText(/Zoznam "Nákup" obsahuje:/)).toBeInTheDocument();
    expect(screen.getByText(/Počet položiek: 5/)).toBeInTheDocument();
    expect(screen.getByText(/Ukončené: 2/)).toBeInTheDocument();
    expect(screen.getByText(/Neukončené: 3/)).toBeInTheDocument();
  });

  it("calls onContinue and cancel handlers", async () => {
    const cancel = vi.fn();
    const onContinue = vi.fn();
    renderModal({ ...baseProps, cancel, onContinue });

    await userEvent.click(screen.getByText("Pokračovať"));
    expect(onContinue).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByText("Zrušiť"));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("calls cancel when the new X button is clicked", async () => {
    const cancel = vi.fn();
    renderModal({ ...baseProps, cancel });

    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
