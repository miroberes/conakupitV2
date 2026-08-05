import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import SideMenuToggle from "./SideMenuToggle";

function renderToggle(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <SideMenuToggle clicked={vi.fn()} {...props} />
    </ThemeProvider>,
  );
}

describe("SideMenuToggle", () => {
  it("renders no unread-dot by default", () => {
    renderToggle();
    expect(screen.queryByTestId("unread-dot")).not.toBeInTheDocument();
  });

  it("renders the unread-dot when hasUnreadNotes is true", () => {
    renderToggle({ hasUnreadNotes: true });
    expect(screen.getByTestId("unread-dot")).toBeInTheDocument();
  });
});
