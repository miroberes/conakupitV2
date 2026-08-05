import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import UnreadNotesList from "./UnreadNotesList";

const ITEMS = [
  {
    listId: "list-1",
    ownerId: "user-1",
    listSlug: "nakup",
    listName: "Nákup",
    itemId: "item-1",
    itemText: "Chlieb",
    lastNoteAt: 200,
  },
  {
    listId: "list-2",
    ownerId: "user-1",
    listSlug: "darceky",
    listName: "Darčeky",
    itemId: "item-2",
    itemText: "Sviečka",
    lastNoteAt: 100,
  },
];

function renderList(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <UnreadNotesList items={ITEMS} onSelect={vi.fn()} {...props} />
    </ThemeProvider>,
  );
}

describe("UnreadNotesList", () => {
  it("renders nothing when given an empty array", () => {
    const { container } = renderList({ items: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the heading and a row per item, showing item text and list name", () => {
    renderList();
    expect(screen.getByText("Nové poznámky")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
    expect(screen.getByText("Nákup")).toBeInTheDocument();
    expect(screen.getByText("Sviečka")).toBeInTheDocument();
    expect(screen.getByText("Darčeky")).toBeInTheDocument();
  });

  it("calls onSelect with the clicked entry", async () => {
    const onSelect = vi.fn();
    renderList({ onSelect });

    await userEvent.click(screen.getByText("Chlieb"));

    expect(onSelect).toHaveBeenCalledWith(ITEMS[0]);
  });
});
