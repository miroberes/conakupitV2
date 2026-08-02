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
