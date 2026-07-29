import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import ListRow from "./ListRow";

describe("ListRow", () => {
  it("renders the translated mark-done and delete alt text when itemKey is set", () => {
    render(
      <ListRow
        itemKey="item-1"
        content="Mlieko"
        done={false}
        clicked={() => {}}
        markdone={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByAltText("mark list item as done")).toBeInTheDocument();
    expect(screen.getByAltText("delete list item")).toBeInTheDocument();
  });
});
