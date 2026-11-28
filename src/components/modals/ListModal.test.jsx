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
    expect(screen.getByText("Uložiť zmeny")).toBeInTheDocument();
  });
});

describe("ListModal submit button disabled state", () => {
  it("is enabled by default when isSubmitDisabled is omitted", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
    });
    expect(screen.getByText("Uložiť zmeny")).not.toBeDisabled();
  });

  it("is disabled when isSubmitDisabled is true", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
      isSubmitDisabled: true,
    });
    expect(screen.getByText("Uložiť zmeny")).toBeDisabled();
  });

  it("does not call onListSubmit when clicked while disabled", async () => {
    const onListSubmit = vi.fn();
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit,
      onListModalCancel: () => {},
      listModalAction: "updateList",
      isSubmitDisabled: true,
    });

    await userEvent.click(screen.getByText("Uložiť zmeny"));

    expect(onListSubmit).not.toHaveBeenCalled();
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

describe("ListModal list type", () => {
  const base = {
    isListModalVisible: true,
    listModalInputChangeHandler: () => {},
    listNameModalInputValue: "",
    onListSubmit: () => {},
    onListModalCancel: () => {},
  };

  it("offers shopping and counter types when creating, with shopping selected by default", () => {
    renderModal({
      ...base,
      listModalAction: "createList",
      onListTypeChange: () => {},
    });

    expect(screen.getByLabelText("Nákupný zoznam")).toBeChecked();
    expect(
      screen.getByLabelText("Počítadlo dávok (napr. doplnky stravy)"),
    ).not.toBeChecked();
  });

  it("reports the chosen type", async () => {
    const onListTypeChange = vi.fn();
    renderModal({ ...base, listModalAction: "createList", onListTypeChange });

    await userEvent.click(
      screen.getByLabelText("Počítadlo dávok (napr. doplnky stravy)"),
    );

    expect(onListTypeChange).toHaveBeenCalledWith("counter");
  });

  it("reflects a controlled counter selection", () => {
    renderModal({
      ...base,
      listModalAction: "createList",
      listType: "counter",
      onListTypeChange: () => {},
    });

    expect(
      screen.getByLabelText("Počítadlo dávok (napr. doplnky stravy)"),
    ).toBeChecked();
    expect(screen.getByLabelText("Nákupný zoznam")).not.toBeChecked();
  });

  it("does not show the type chooser when renaming, since a list's type is fixed at creation", () => {
    renderModal({
      ...base,
      listModalAction: "updateList",
      onListTypeChange: () => {},
    });

    expect(screen.queryByLabelText("Nákupný zoznam")).not.toBeInTheDocument();
  });

  it("hides the notes option when showNotesOption is false (counter lists have no notes)", () => {
    renderModal({
      ...base,
      listModalAction: "updateList",
      notesEnabled: true,
      onNotesEnabledChange: () => {},
      showNotesOption: false,
    });

    expect(
      screen.queryByText("Povoliť poznámky k položkám"),
    ).not.toBeInTheDocument();
  });
});
