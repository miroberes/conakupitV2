import { render, screen } from "@testing-library/react";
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
