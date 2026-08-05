import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import ListModal from "./ListModal";

function renderModal(props) {
  return render(
    <ThemeProvider theme={theme}>
      <ListModal {...props} />
    </ThemeProvider>,
  );
}

describe("ListModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({
      isListModalVisible: false,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "createList",
    });
    expect(screen.queryByText("Vytvorte nový zoznam")).not.toBeInTheDocument();
  });

  it("shows the create-mode title and submit caption", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "createList",
    });
    expect(screen.getByText("Vytvorte nový zoznam")).toBeInTheDocument();
    expect(screen.getByText("Pridať zoznam")).toBeInTheDocument();
  });

  it("shows the rename-mode title and submit caption", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
    });
    expect(screen.getByText("Zmeňte názov zoznamu")).toBeInTheDocument();
    expect(screen.getByText("Zmeniť názov zoznamu")).toBeInTheDocument();
  });
});

describe("ListModal notes-enabled checkbox", () => {
  it("does not render the checkbox in create mode", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "createList",
      notesEnabled: true,
      onNotesEnabledChange: () => {},
    });
    expect(
      screen.queryByRole("checkbox", { name: "Povoliť poznámky k položkám" }),
    ).not.toBeInTheDocument();
  });

  it("renders the checkbox, checked, in rename/edit mode when notes are enabled", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
      notesEnabled: true,
      onNotesEnabledChange: () => {},
    });
    const checkbox = screen.getByRole("checkbox", {
      name: "Povoliť poznámky k položkám",
    });
    expect(checkbox).toHaveAttribute("aria-checked", "true");
  });

  it("renders the checkbox unchecked when notes are disabled for the list", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
      notesEnabled: false,
      onNotesEnabledChange: () => {},
    });
    expect(
      screen.getByRole("checkbox", { name: "Povoliť poznámky k položkám" }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("calls onNotesEnabledChange with the toggled value when clicked", async () => {
    const onNotesEnabledChange = vi.fn();
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
      notesEnabled: true,
      onNotesEnabledChange,
    });

    await userEvent.click(
      screen.getByRole("checkbox", { name: "Povoliť poznámky k položkám" }),
    );

    expect(onNotesEnabledChange).toHaveBeenCalledWith(false);
  });
});
