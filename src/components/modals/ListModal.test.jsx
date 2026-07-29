import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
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
