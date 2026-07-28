import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import ListOfLists from "./ListOfLists";

const CURRENT_USER = { uid: "current-user-uid" };

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: CURRENT_USER }),
}));

function renderList(ownerId) {
  const lists = {
    list1: { listName: "Zoznam", ownerId },
  };

  return render(
    <ThemeProvider theme={theme}>
      <ListOfLists
        lists={lists}
        currentListName="Zoznam"
        clicked={() => {}}
        loadingLists={false}
        onDelete={() => {}}
        isDeleteListModalVisible={false}
        isListModalVisible={false}
        onCreateList={() => {}}
        onUpdateList={() => {}}
        onShare={() => {}}
        confirmDelete={() => {}}
        cancelDelete={() => {}}
        listContent={null}
      />
    </ThemeProvider>,
  );
}

describe("ListOfLists delete-button ownership gating", () => {
  it("hides the delete button when the current user is not the owner", () => {
    renderList("someone-else-uid");

    expect(screen.queryByAltText("Zmazať zoznam")).not.toBeInTheDocument();
  });

  it("shows the delete button when the current user is the owner", () => {
    renderList(CURRENT_USER.uid);

    expect(screen.getByAltText("Zmazať zoznam")).toBeInTheDocument();
  });
});
