import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import "../../i18n";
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

    expect(
      screen.queryByRole("button", { name: "Zmazať zoznam" }),
    ).not.toBeInTheDocument();
  });

  it("shows the delete button when the current user is the owner", () => {
    renderList(CURRENT_USER.uid);

    expect(
      screen.getByRole("button", { name: "Zmazať zoznam" }),
    ).toBeInTheDocument();
  });
});

function renderMultipleLists(lists) {
  return render(
    <ThemeProvider theme={theme}>
      <ListOfLists
        lists={lists}
        currentListName={null}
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

describe("ListOfLists ordering", () => {
  it("sorts lists alphanumerically, case-insensitively, respecting Slovak accents", () => {
    const lists = {
      list1: { listName: "Nákup 10", ownerId: CURRENT_USER.uid },
      list2: { listName: "nákup 2", ownerId: CURRENT_USER.uid },
      list3: { listName: "Ulica", ownerId: CURRENT_USER.uid },
      list4: { listName: "Auto", ownerId: CURRENT_USER.uid },
      list5: { listName: "banán", ownerId: CURRENT_USER.uid },
    };

    const { container } = renderMultipleLists(lists);

    const expectedOrder = ["Auto", "banán", "nákup 2", "Nákup 10", "Ulica"];
    const positions = expectedOrder.map((name) =>
      container.textContent.indexOf(name),
    );

    positions.forEach((pos, i) => {
      expect(pos).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(pos).toBeGreaterThan(positions[i - 1]);
    });
  });
});

describe("ListOfLists translated labels", () => {
  it("shows the translated heading and create-list button", () => {
    renderList(CURRENT_USER.uid);

    expect(screen.getByText("Moje zoznamy")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    ).toBeInTheDocument();
  });

  it("shows the translated empty-state message when there are no lists", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListOfLists
          lists={{}}
          currentListName={null}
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

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});
