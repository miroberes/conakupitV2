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

describe("ListRow category reassignment", () => {
  it("does not render the reassign-category icon when canReassignCategory is false", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory={false}
          categoryNames={[]}
          onReassignCategory={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).not.toBeInTheDocument();
  });

  it("renders the reassign-category icon when canReassignCategory is true", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory
          categoryNames={["Mliečne"]}
          onReassignCategory={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toBeInTheDocument();
  });

  it("keeps the item's own name visible while the reassign-category form is open", async () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory
          categoryNames={["Mliečne"]}
          onReassignCategory={vi.fn()}
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("calls onReassignCategory with the trimmed typed category name", async () => {
    const onReassignCategory = vi.fn().mockResolvedValue(true);
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory
          categoryNames={["Mliečne"]}
          onReassignCategory={onReassignCategory}
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "  Ovocie  ");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onReassignCategory).toHaveBeenCalledWith("Ovocie");
  });

  it("shows an error and does not call onReassignCategory for a too-short category name", async () => {
    const onReassignCategory = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory
          categoryNames={[]}
          onReassignCategory={onReassignCategory}
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onReassignCategory).not.toHaveBeenCalled();
  });
});

describe("ListRow edit/delete gating", () => {
  it("hides the delete button and renders the item as non-clickable when canEditOrDelete is false", () => {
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
    expect(screen.getByText("Mlieko")).toHaveStyle({ cursor: "default" });
    expect(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    ).toBeInTheDocument();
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
});
