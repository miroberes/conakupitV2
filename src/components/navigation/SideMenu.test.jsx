import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import { ColorSchemeProvider } from "../../contexts/ColorSchemeContext";
import SideMenu from "./SideMenu";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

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

function renderSideMenu(props = {}) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ColorSchemeProvider>
          <SideMenu isAuthenticated={false} close={vi.fn()} {...props} />
        </ColorSchemeProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("SideMenu", () => {
  it("renders no unread-notes section when unreadNoteItems is empty or omitted", () => {
    renderSideMenu();
    expect(screen.queryByText("Nové poznámky")).not.toBeInTheDocument();
  });

  it("renders the unread-notes section when unreadNoteItems is non-empty", () => {
    renderSideMenu({ unreadNoteItems: UNREAD_ITEMS });
    expect(screen.getByText("Nové poznámky")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("selecting an unread item calls onSelectUnreadItem and closes the panel", async () => {
    const onSelectUnreadItem = vi.fn();
    const close = vi.fn();
    renderSideMenu({
      unreadNoteItems: UNREAD_ITEMS,
      onSelectUnreadItem,
      close,
    });

    await userEvent.click(screen.getByText("Chlieb"));

    expect(onSelectUnreadItem).toHaveBeenCalledWith(UNREAD_ITEMS[0]);
    expect(close).toHaveBeenCalled();
  });
});
