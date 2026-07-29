import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../i18n";
import ListModal from "./ListModal";

describe("ListModal", () => {
  it("renders nothing when not visible", () => {
    render(
      <ListModal
        isListModalVisible={false}
        listModalInputChangeHandler={() => {}}
        listNameModalInputValue=""
        onListSubmit={() => {}}
        onListModalCancel={() => {}}
        listModalAction="createList"
      />,
    );
    expect(screen.queryByText("Vytvorte nový zoznam")).not.toBeInTheDocument();
  });

  it("shows the create-mode title and submit caption", () => {
    render(
      <ListModal
        isListModalVisible
        listModalInputChangeHandler={() => {}}
        listNameModalInputValue=""
        onListSubmit={() => {}}
        onListModalCancel={() => {}}
        listModalAction="createList"
      />,
    );
    expect(screen.getByText("Vytvorte nový zoznam")).toBeInTheDocument();
    expect(screen.getByText("Pridať zoznam")).toBeInTheDocument();
  });

  it("shows the rename-mode title and submit caption", () => {
    render(
      <ListModal
        isListModalVisible
        listModalInputChangeHandler={() => {}}
        listNameModalInputValue="Nákup"
        onListSubmit={() => {}}
        onListModalCancel={() => {}}
        listModalAction="updateList"
      />,
    );
    expect(screen.getByText("Zmeňte názov zoznamu")).toBeInTheDocument();
    expect(screen.getByText("Zmeniť názov zoznamu")).toBeInTheDocument();
  });
});
