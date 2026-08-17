import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import DeleteModal from "./DeleteModal";

function renderModal(props) {
  return render(
    <ThemeProvider theme={theme}>
      <DeleteModal {...props} />
    </ThemeProvider>,
  );
}

describe("DeleteModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({
      visible: false,
      confirm: () => {},
      cancel: () => {},
      listDeleting: "Nákup",
    });
    expect(screen.queryByText(/Naozaj chcete zmazať/)).not.toBeInTheDocument();
  });

  it("renders the confirmation title", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      listDeleting: "Nákup",
    });

    expect(screen.getByText("Potvrdiť zmazanie")).toBeInTheDocument();
  });

  it("renders the list name in bold within the translated confirm message", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      listDeleting: "Nákup",
    });

    expect(
      screen.getByText("Nákup", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Naozaj chcete zmazať/)).toBeInTheDocument();
  });

  it("calls confirm and cancel handlers", async () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    renderModal({
      visible: true,
      confirm,
      cancel,
      listDeleting: "Nákup",
    });

    await userEvent.click(screen.getByText("Zmazať"));
    expect(confirm).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByText("Zrušiť"));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("renders a plain caption string when no list/list-item is given", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      caption: "Maslo",
    });

    expect(
      screen.getByText("Maslo", { selector: "strong" }),
    ).toBeInTheDocument();
  });

  it("renders an optional warning line below the confirm message when provided", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      caption: "3 dokončených položiek",
      warning: "Nekatalogizované položky budú vymazané.",
    });

    expect(
      screen.getByText("Nekatalogizované položky budú vymazané."),
    ).toBeInTheDocument();
  });

  it("renders no warning line when the warning prop is omitted", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      listDeleting: "Nákup",
    });

    expect(screen.queryByText(/Nekatalogizované/)).not.toBeInTheDocument();
  });

  it("renders an optional count label line below the confirm message when provided", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      caption: "všetky dokončené položky",
      countLabel: "Počet položiek na zmazanie: 3",
    });

    expect(
      screen.getByText("Počet položiek na zmazanie: 3"),
    ).toBeInTheDocument();
  });

  it("renders no count label line when the countLabel prop is omitted", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      listDeleting: "Nákup",
    });

    expect(screen.queryByText(/Počet položiek/)).not.toBeInTheDocument();
  });

  it("calls cancel when the new X button is clicked", async () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    renderModal({
      visible: true,
      confirm,
      cancel,
      listDeleting: "Nákup",
    });

    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
