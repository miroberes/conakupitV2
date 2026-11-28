import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import "../../i18n";
import { fetchNicknames } from "../../services/auth";
import ListOfLists from "./ListOfLists";

const CURRENT_USER = { uid: "current-user-uid" };

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: CURRENT_USER }),
}));

vi.mock("../../services/auth", () => ({
  fetchNicknames: vi.fn().mockResolvedValue({}),
}));

function renderLists(lists, clicked = () => {}, extraProps = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <ListOfLists
        lists={lists}
        clicked={clicked}
        loadingLists={false}
        onCreateList={() => {}}
        {...extraProps}
      />
    </ThemeProvider>,
  );
}

describe("ListOfLists navigation", () => {
  it("calls clicked with the list id and data when a row is clicked", async () => {
    const clicked = vi.fn();
    const listData = {
      listName: "Zoznam",
      ownerId: CURRENT_USER.uid,
      listSlug: "zoznam",
    };
    renderLists({ list1: listData }, clicked);

    await userEvent.click(screen.getByText("Zoznam"));

    expect(clicked).toHaveBeenCalledWith("list1", listData);
  });

  it("shows the owner's nickname tag for a list you don't own", async () => {
    fetchNicknames.mockResolvedValue({ "someone-else-uid": "bob" });
    renderLists({
      list1: {
        listName: "Zdieľaný",
        ownerId: "someone-else-uid",
        listSlug: "zdielany",
      },
    });

    expect(await screen.findByText("(bob)")).toBeInTheDocument();
  });

  it("does not show an owner tag for a list you own", () => {
    renderLists({
      list1: {
        listName: "Zoznam",
        ownerId: CURRENT_USER.uid,
        listSlug: "zoznam",
      },
    });

    expect(screen.queryByText(/^\(/)).not.toBeInTheDocument();
  });
});

describe("ListOfLists ordering", () => {
  it("sorts lists alphanumerically, case-insensitively, respecting Slovak accents", () => {
    const lists = {
      list1: {
        listName: "Nákup 10",
        ownerId: CURRENT_USER.uid,
        listSlug: "nakup-10",
      },
      list2: {
        listName: "nákup 2",
        ownerId: CURRENT_USER.uid,
        listSlug: "nakup-2",
      },
      list3: {
        listName: "Ulica",
        ownerId: CURRENT_USER.uid,
        listSlug: "ulica",
      },
      list4: { listName: "Auto", ownerId: CURRENT_USER.uid, listSlug: "auto" },
      list5: {
        listName: "banán",
        ownerId: CURRENT_USER.uid,
        listSlug: "banan",
      },
    };

    const { container } = renderLists(lists);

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
    renderLists({
      list1: {
        listName: "Zoznam",
        ownerId: CURRENT_USER.uid,
        listSlug: "zoznam",
      },
    });

    expect(screen.getByText("Moje zoznamy")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    ).toBeInTheDocument();
  });

  it("shows the translated empty-state message when there are no lists", () => {
    renderLists({});

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});

describe("ListOfLists unread notification dot", () => {
  const LISTS = {
    list1: {
      listName: "Nákup",
      ownerId: CURRENT_USER.uid,
      listSlug: "nakup",
    },
    list2: {
      listName: "Drogéria",
      ownerId: CURRENT_USER.uid,
      listSlug: "drogeria",
    },
  };

  it("shows a dot on a list that has an unread note", () => {
    renderLists(LISTS, () => {}, { unreadListIds: new Set(["list1"]) });

    expect(screen.getAllByTestId("unread-dot")).toHaveLength(1);
  });

  it("shows no dot on a list with no unread notes", () => {
    renderLists(LISTS, () => {}, { unreadListIds: new Set() });

    expect(screen.queryByTestId("unread-dot")).not.toBeInTheDocument();
  });

  it("shows a dot per list, independently, when multiple lists have unread notes", () => {
    renderLists(LISTS, () => {}, {
      unreadListIds: new Set(["list1", "list2"]),
    });

    expect(screen.getAllByTestId("unread-dot")).toHaveLength(2);
  });

  it("defaults to no dots when unreadListIds isn't provided", () => {
    renderLists(LISTS);

    expect(screen.queryByTestId("unread-dot")).not.toBeInTheDocument();
  });
});

describe("ListOfLists counter lists", () => {
  it("tags counter lists so they can be told apart from shopping lists", () => {
    renderLists({
      a: {
        listName: "Vitamíny",
        ownerId: CURRENT_USER.uid,
        listType: "counter",
      },
      b: { listName: "Nákup", ownerId: CURRENT_USER.uid },
    });

    expect(screen.getAllByText("(počítadlo)")).toHaveLength(1);
    expect(screen.getByText("Vitamíny").textContent).toContain("(počítadlo)");
    expect(screen.getByText("Nákup").textContent).not.toContain("(počítadlo)");
  });
});
