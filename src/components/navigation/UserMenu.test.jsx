import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import UserMenu from "./UserMenu";

const UNREAD_ITEMS = [
  {
    listId: "list-1",
    ownerId: "user-1",
    listSlug: "nakup",
    listName: "Nákup",
    itemId: "item-1",
    itemText: "Chlieb",
    lastNoteAt: 100,
  },
];

function renderUserMenu(props = {}) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <UserMenu nickname="alice" close={() => {}} {...props} />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("UserMenu", () => {
  it("shows the translated profile link (not a bare logout link) after opening the dropdown", async () => {
    renderUserMenu();

    await userEvent.click(screen.getByText("alice"));

    expect(screen.getAllByText("Profil").length).toBeGreaterThan(0);
    expect(screen.queryByText("Odhlásiť")).not.toBeInTheDocument();
  });

  it("renders no unread-dot when unreadNoteItems is empty or omitted", () => {
    renderUserMenu();
    expect(screen.queryByTestId("unread-dot")).not.toBeInTheDocument();
  });

  it("renders the unread-dot when unreadNoteItems is non-empty", () => {
    renderUserMenu({ unreadNoteItems: UNREAD_ITEMS });
    expect(screen.getByTestId("unread-dot")).toBeInTheDocument();
  });

  it("renders the unread-notes panel inside the dropdown, and selecting an item calls onSelectUnreadItem, closes the dropdown, and calls close", async () => {
    const onSelectUnreadItem = vi.fn();
    const close = vi.fn();
    renderUserMenu({
      unreadNoteItems: UNREAD_ITEMS,
      onSelectUnreadItem,
      close,
    });

    await userEvent.click(screen.getByText("alice"));
    expect(screen.getByText("Nové poznámky")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Chlieb"));

    expect(onSelectUnreadItem).toHaveBeenCalledWith(UNREAD_ITEMS[0]);
    expect(close).toHaveBeenCalled();
    // The dropdown itself closed too (profile link no longer rendered).
    expect(screen.queryByText("Profil")).not.toBeInTheDocument();
  });

  it("renders a different displayed nickname than a plain email local-part when given one with different casing", () => {
    renderUserMenu({ nickname: "Zuzka22" });
    expect(screen.getByText("Zuzka22")).toBeInTheDocument();
  });

  it("passes the current route to /profile as location.state.from, so the profile page can offer a labelled way back", async () => {
    function LocationProbe() {
      const location = useLocation();
      return <div data-testid="probe">{JSON.stringify(location.state)}</div>;
    }

    render(
      <MemoryRouter initialEntries={["/list-editor/u1/nakup"]}>
        <ThemeProvider theme={theme}>
          <Routes>
            <Route
              path="/list-editor/u1/nakup"
              element={<UserMenu nickname="alice" close={() => {}} />}
            />
            <Route path="/profile" element={<LocationProbe />} />
          </Routes>
        </ThemeProvider>
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByText("alice"));
    await userEvent.click(screen.getByText("Profil"));

    expect(screen.getByTestId("probe")).toHaveTextContent(
      '{"from":"/list-editor/u1/nakup"}',
    );
  });
});
