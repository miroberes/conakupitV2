import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import ListRow from "./ListRow";

describe("ListRow", () => {
  it("renders the translated mark-done checkbox and delete button when itemKey is set", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "delete list item" }),
    ).toBeInTheDocument();
  });
});

describe("ListRow edit/delete gating", () => {
  it("hides the delete button but still renders the item as clickable when canEditOrDelete is false, so non-owners can reach copy/move", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canEditOrDelete={false}
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "delete list item" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toHaveStyle({ cursor: "pointer" });
    expect(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mlieko").parentElement).toHaveStyle({
      cursor: "pointer",
    });
  });

  it("shows the delete button and a clickable item when canEditOrDelete is true", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canEditOrDelete
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", { name: "delete list item" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toHaveStyle({ cursor: "pointer" });
    expect(screen.getByText("Mlieko").parentElement).toHaveStyle({
      cursor: "pointer",
    });
  });
});

describe("ListRow click target", () => {
  it("opens edit when clicking the text area, even off the text itself", async () => {
    const clicked = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={clicked}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canEditOrDelete
        />
      </ThemeProvider>,
    );

    // click the wrapping div, not the text node itself
    await userEvent.click(screen.getByText("Mlieko").parentElement);

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("still opens edit (view) when canEditOrDelete is false, so a non-owner can reach copy/move", async () => {
    const clicked = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={clicked}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canEditOrDelete={false}
        />
      </ThemeProvider>,
    );

    await userEvent.click(screen.getByText("Mlieko").parentElement);

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("marks the item done without opening edit when the checkbox is clicked", async () => {
    const clicked = vi.fn();
    const markdone = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={clicked}
          markdone={markdone}
          onDelete={vi.fn()}
          canEditOrDelete
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    );

    expect(markdone).toHaveBeenCalledWith("item-1");
    expect(clicked).not.toHaveBeenCalled();
  });

  it("deletes the item without opening edit when the delete button is clicked", async () => {
    const clicked = vi.fn();
    const onDelete = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={clicked}
          markdone={vi.fn()}
          onDelete={onDelete}
          canEditOrDelete
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "delete list item" }),
    );

    expect(onDelete).toHaveBeenCalledWith("item-1");
    expect(clicked).not.toHaveBeenCalled();
  });

  it("does not open edit when clicking the row's own padding, outside the text area", async () => {
    const clicked = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={clicked}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canEditOrDelete
        />
      </ThemeProvider>,
    );

    const row = screen.getByText("Mlieko").parentElement.parentElement;
    await userEvent.click(row);

    expect(clicked).not.toHaveBeenCalled();
  });

  // jsdom doesn't run layout, so it can't verify the text wrapper actually
  // fills the row's height (align-items: center on the row would otherwise
  // shrink it to the text's line-height, leaving the row's own top/bottom
  // padding un-clickable) - assert on source instead, same approach as
  // ListEditorForm.test.jsx's font-size/textarea-sizing checks.
  it("stretches the text wrapper to the row's full height, not just the text's line-height", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(join(__dirname, "./ListRow.jsx"), "utf-8");

    const itemTextAreaBlock = source.match(
      /const ItemTextArea = styled\.div`[^`]*`/,
    )[0];
    expect(itemTextAreaBlock).toMatch(/align-self:\s*stretch/);
  });
});

describe("ListRow done/undone history", () => {
  const DONE_BY = [{ uid: "u1", email: "bob@example.com", at: 1000 }];

  it("does not render a history toggle when isSharedList is false, even with history entries", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={DONE_BY}
          isSharedList={false}
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "zobraziť históriu položky" }),
    ).not.toBeInTheDocument();
  });

  it("does not render a history toggle when there is no history yet, even on a shared list", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          isSharedList
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "zobraziť históriu položky" }),
    ).not.toBeInTheDocument();
  });

  it("renders a history toggle on a shared list with history, and expands to show who/when on click", async () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={DONE_BY}
          isSharedList
        />
      </ThemeProvider>,
    );

    const toggle = screen.getByRole("button", {
      name: "zobraziť históriu položky",
    });
    expect(screen.queryByText(/bob/)).not.toBeInTheDocument();

    await userEvent.click(toggle);

    expect(screen.getByText(/bob/)).toBeInTheDocument();
  });

  it("renders combined doneBy/undoneBy history entries newest-first", async () => {
    const historyDoneBy = [
      { uid: "u1", email: "bob@example.com", at: 3000 },
      { uid: "u3", email: "dave@example.com", at: 1000 },
    ];
    const historyUndoneBy = [
      { uid: "u2", email: "carol@example.com", at: 5000 },
    ];

    const { container } = render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={historyDoneBy}
          undoneBy={historyUndoneBy}
          isSharedList
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "zobraziť históriu položky" }),
    );

    const expectedOrder = ["carol", "bob", "dave"];
    const positions = expectedOrder.map((text) =>
      container.textContent.indexOf(text),
    );

    positions.forEach((pos, i) => {
      expect(pos).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(pos).toBeGreaterThan(positions[i - 1]);
    });
  });

  it("prefers the nickname field over the email-derived fallback when both would be present", async () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={[{ uid: "u1", nickname: "Zuzka", at: 1000 }]}
          isSharedList
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "zobraziť históriu položky" }),
    );

    expect(screen.getByText(/Zuzka/)).toBeInTheDocument();
  });

  it("falls back to uid without crashing when a history entry has neither nickname nor email", async () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={[{ uid: "u1", at: 1000 }]}
          isSharedList
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "zobraziť históriu položky" }),
    );

    expect(screen.getByText(/u1/)).toBeInTheDocument();
  });
});

describe("ListRow discussion icon", () => {
  it("renders the discussion icon and calls onOpenNotes when clicked", async () => {
    const onOpenNotes = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={onOpenNotes}
        />
      </ThemeProvider>,
    );

    const button = screen.getByRole("button", { name: "diskusia k položke" });
    expect(button).toBeInTheDocument();

    await userEvent.click(button);

    expect(onOpenNotes).toHaveBeenCalledTimes(1);
  });

  it("does not render the discussion icon when itemKey is not set", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow content="Mlieko" done={false} onOpenNotes={vi.fn()} />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "diskusia k položke" }),
    ).not.toBeInTheDocument();
  });

  it("shows the unread-dot badge on the discussion icon when hasUnreadNotes is true", () => {
    const { container } = render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
          hasUnreadNotes
        />
      </ThemeProvider>,
    );

    expect(
      container.querySelector('[data-testid="unread-dot"]'),
    ).toBeInTheDocument();
  });

  it("hides the unread-dot badge on the discussion icon when hasUnreadNotes is false or omitted", () => {
    const { container } = render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(container.querySelector('[data-testid="unread-dot"]')).toBeNull();
  });

  it("uses the default discussion tooltip when notesDisabled is false or omitted", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", { name: "diskusia k položke" }),
    ).toBeInTheDocument();
  });

  it("uses discussionTooltip and shows the strike-through visual when notesDisabled is true", () => {
    const { container } = render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
          notesDisabled
          discussionTooltip="poznámky vypnuté vlastníkom zoznamu"
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", {
        name: "poznámky vypnuté vlastníkom zoznamu",
      }),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeInTheDocument();
  });

  it("stays clickable and still calls onOpenNotes when notesDisabled is true", async () => {
    const onOpenNotes = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={onOpenNotes}
          notesDisabled
          discussionTooltip="poznámky vypnuté vlastníkom zoznamu"
        />
      </ThemeProvider>,
    );

    const button = screen.getByRole("button", {
      name: "poznámky vypnuté vlastníkom zoznamu",
    });
    expect(button).not.toBeDisabled();
    await userEvent.click(button);

    expect(onOpenNotes).toHaveBeenCalledTimes(1);
  });
});
